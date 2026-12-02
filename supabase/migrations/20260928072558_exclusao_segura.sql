set local lock_timeout = '10s';
-- Additive update to the existing frota schema. No existing history is deleted.
alter table frota.categorias add column ativo boolean not null default true;
do $$ declare t text; begin
 foreach t in array array['motoristas','veiculos','categorias','perguntas','modelos_checklist'] loop
  execute format('alter table frota.%I add column inativado_em timestamptz',t);
  execute format('revoke delete on frota.%I from authenticated',t);
 end loop;
end $$;

-- Catalog writes and checklist submission share a lock, so a deletion cannot
-- race a new reference. Statement triggers take the lock before row locks.
create function private.lock_frota_catalog() returns trigger
language plpgsql security definer set search_path='' as $$ begin
 perform pg_catalog.pg_advisory_xact_lock(724719,1); return null;
end $$;
create function private.stamp_frota_inactive() returns trigger
language plpgsql set search_path='' as $$ begin
 if new.ativo then new.inativado_em:=null;
 elsif tg_op='INSERT' then new.inativado_em:=clock_timestamp();
 elsif old.ativo then new.inativado_em:=clock_timestamp();
 else new.inativado_em:=old.inativado_em; end if;
 return new;
end $$;
do $$ declare t text; begin
 foreach t in array array['motoristas','veiculos','categorias','perguntas','modelos_checklist','modelo_perguntas','modelo_versoes'] loop
  execute format('create trigger catalog_lock before insert or update or delete on frota.%I for each statement execute function private.lock_frota_catalog()',t);
 end loop;
 foreach t in array array['motoristas','veiculos','categorias','perguntas','modelos_checklist'] loop
  execute format('create trigger inactive_stamp before insert or update on frota.%I for each row execute function private.stamp_frota_inactive()',t);
 end loop;
end $$;

-- Reissue only changed current versions. Existing JSON snapshots, answers,
-- photos and non-conformities are immutable here, even if no checklist used them.
create function private.prune_inactive_frota_questions() returns trigger
language plpgsql security definer set search_path='' as $$
declare ver record; items jsonb;
begin
 if tg_table_name='modelos_checklist' then
  if not new.ativo or old.ativo then return new; end if;
 elsif new.ativo or not old.ativo then return new; end if;
 for ver in
  select latest.* from frota.modelos_checklist m
  cross join lateral (select v.* from frota.modelo_versoes v where v.modelo_id=m.id order by v.created_at desc,v.id desc limit 1) latest
  where m.ativo
 loop
  select coalesce(jsonb_agg(j.item order by j.ord),'[]'::jsonb) into items
  from jsonb_array_elements(ver.perguntas) with ordinality j(item,ord)
  join frota.perguntas q on q.id=(j.item->>'id')::uuid and q.ativo
  join frota.categorias c on c.id=q.categoria_id and c.ativo
  join frota.categorias original on original.id=(j.item->>'categoria_id')::uuid and original.ativo;
  if items is distinct from ver.perguntas then
   delete from frota.modelo_perguntas mp where mp.modelo_id=ver.modelo_id
    and not exists(select 1 from jsonb_array_elements(items) j where (j->>'id')::uuid=mp.pergunta_id);
   insert into frota.modelo_versoes(modelo_id,perguntas,created_at)
    values(ver.modelo_id,items,greatest(clock_timestamp(),ver.created_at+interval '1 microsecond'));
  end if;
 end loop;
 return new;
end $$;
create trigger prune_inactive_questions after update of ativo on frota.perguntas
 for each row execute function private.prune_inactive_frota_questions();
create trigger prune_inactive_categories after update of ativo on frota.categorias
 for each row execute function private.prune_inactive_frota_questions();

create trigger prune_reactivated_templates after update of ativo on frota.modelos_checklist
 for each row execute function private.prune_inactive_frota_questions();

create function frota.retire_catalog_item(p_entity text,p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare record_data jsonb; linked boolean:=false;
begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 if p_entity is null or p_entity not in ('modelos_checklist','perguntas','categorias','motoristas','veiculos') then raise exception 'Cadastro inválido'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724719,1);
 execute format('select to_jsonb(t) from frota.%I t where id=$1 for update',p_entity) into record_data using p_id;
 if record_data is null then raise exception 'Cadastro não encontrado. Atualize a lista.'; end if;
 case p_entity
 when 'modelos_checklist' then
  linked:=exists(select 1 from frota.veiculos where modelo_checklist_id=p_id)
   or exists(select 1 from frota.modelo_versoes where modelo_id=p_id)
   or exists(select 1 from frota.modelo_perguntas where modelo_id=p_id);
 when 'perguntas' then
  linked:=exists(select 1 from frota.modelo_perguntas where pergunta_id=p_id)
   or exists(select 1 from frota.checklist_respostas where pergunta_id=p_id)
   or exists(select 1 from frota.checklist_fotos where pergunta_id=p_id)
   or exists(select 1 from frota.modelo_versoes v,jsonb_array_elements(v.perguntas) j where j->>'id'=p_id::text);
 when 'categorias' then
  linked:=exists(select 1 from frota.perguntas where categoria_id=p_id)
   or exists(select 1 from frota.modelo_versoes v,jsonb_array_elements(v.perguntas) j where j->>'categoria_id'=p_id::text);
 when 'motoristas' then linked:=exists(select 1 from frota.checklists where motorista_id=p_id);
 when 'veiculos' then linked:=exists(select 1 from frota.checklists where veiculo_id=p_id);
 end case;
 if not linked then
  begin
   execute format('delete from frota.%I where id=$1',p_entity) using p_id;
   -- Auth users are deliberately retained: they may belong to the legacy
   -- application. Without a frota profile/PIN they have no fleet access.
   return jsonb_build_object('action','deleted');
  exception when foreign_key_violation then linked:=true;
  end;
 end if;
 execute format('update frota.%I set ativo=false where id=$1',p_entity) using p_id;
 return jsonb_build_object('action','archived');
end $$;
revoke all on function frota.retire_catalog_item(text,uuid) from public,anon;
grant execute on function frota.retire_catalog_item(text,uuid) to authenticated;
revoke all on function private.lock_frota_catalog(),private.stamp_frota_inactive(),private.prune_inactive_frota_questions() from public,anon,authenticated;

create or replace function frota.publish_template(p_modelo uuid,p_perguntas uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; items jsonb; begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724719,1);
 if not exists(select 1 from frota.modelos_checklist where id=p_modelo and ativo) then raise exception 'Modelo inválido ou inativo'; end if;
 if coalesce(cardinality(p_perguntas),0)=0 then raise exception 'Vincule ao menos uma pergunta'; end if;
 if (select count(distinct x) from unnest(p_perguntas) x)<>cardinality(p_perguntas) then raise exception 'Perguntas repetidas'; end if;
 if (select count(*) from frota.perguntas p join frota.categorias c on c.id=p.categoria_id where p.id=any(p_perguntas) and p.ativo and c.ativo)<>cardinality(p_perguntas) then raise exception 'Pergunta ou categoria inativa'; end if;
 delete from frota.modelo_perguntas where modelo_id=p_modelo;
 insert into frota.modelo_perguntas(modelo_id,pergunta_id,ordem) select p_modelo,x,n::int from unnest(p_perguntas) with ordinality a(x,n);
 select jsonb_agg(jsonb_build_object('id',p.id,'texto',p.texto,'categoria',c.nome,'categoria_id',c.id,'ordem',mp.ordem) order by mp.ordem) into items from frota.modelo_perguntas mp join frota.perguntas p on p.id=mp.pergunta_id join frota.categorias c on c.id=p.categoria_id where mp.modelo_id=p_modelo;
 insert into frota.modelo_versoes(modelo_id,perguntas,created_at) values(p_modelo,items,greatest(clock_timestamp(),(select max(created_at)+interval '1 microsecond' from frota.modelo_versoes where modelo_id=p_modelo))) returning id into v;
 return v; end $$;

create or replace function frota.submit_checklist(p_id uuid,p_veiculo uuid,p_versao uuid,p_realizado timestamptz,p_respostas jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare drv frota.motoristas; v frota.veiculos; ver frota.modelo_versoes; dt date; a jsonb; q jsonb; rid uuid; existing frota.checklists; bad boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock_shared(724719,1);
 select * into drv from frota.motoristas where id=auth.uid() and ativo;
 if drv.id is null then raise exception 'Motorista sem acesso'; end if;
 select * into existing from frota.checklists where id=p_id;
 if found then
  if existing.motorista_id<>drv.id or existing.veiculo_id<>p_veiculo then raise exception 'Identificador inválido'; end if;
  return jsonb_build_object('id',existing.id,'duplicado',false,'repeticao',true);
 end if;
 if p_realizado>now()+interval '5 minutes' or p_realizado<now()-interval '7 days' then raise exception 'Data fora do prazo de sincronização de 7 dias'; end if;
 dt:=(p_realizado at time zone (select timezone from frota.configuracoes where id))::date;
 select * into v from frota.veiculos where id=p_veiculo and (ativo or p_realizado<inativado_em);
 if v.id is null then raise exception 'Veículo inativo ou inexistente'; end if;
 select * into ver from frota.modelo_versoes where id=p_versao and modelo_id=v.modelo_checklist_id;
 if ver.id is null then raise exception 'Modelo alterado: solicite verificação ao administrador'; end if;
 if not exists(select 1 from frota.modelos_checklist where id=ver.modelo_id and (ativo or p_realizado<inativado_em)) then raise exception 'Modelo inativo. Atualize os cadastros.'; end if;
 if jsonb_array_length(ver.perguntas)=0 then raise exception 'Modelo sem perguntas ativas. Avise o administrador.'; end if;
 if exists(
  select 1 from jsonb_array_elements(ver.perguntas) j
  left join frota.perguntas pq on pq.id=(j->>'id')::uuid
  left join frota.categorias pc on pc.id=(j->>'categoria_id')::uuid
  left join frota.categorias current_cat on current_cat.id=pq.categoria_id
  where pq.id is null or pc.id is null or current_cat.id is null
   or not (pq.ativo or coalesce(p_realizado<pq.inativado_em,false))
   or not (pc.ativo or coalesce(p_realizado<pc.inativado_em,false))
   or not (current_cat.ativo or coalesce(p_realizado<current_cat.inativado_em,false))
 ) then raise exception 'Pergunta ou categoria inativa. Atualize os cadastros e inicie um novo checklist.'; end if;
 if p_respostas is null or p_realizado is null or p_veiculo is null or p_versao is null or p_id is null then raise exception 'Dados incompletos'; end if;
 if p_realizado<ver.created_at-interval '5 minutes' then raise exception 'Versão posterior à data do checklist'; end if;
 if jsonb_typeof(p_respostas)<>'array' or jsonb_array_length(p_respostas)<>jsonb_array_length(ver.perguntas) then raise exception 'Responda todas as perguntas'; end if;
 if (select count(distinct x->>'pergunta_id') from jsonb_array_elements(p_respostas) x)<>jsonb_array_length(ver.perguntas) then raise exception 'Respostas repetidas'; end if;
 if exists(select 1 from jsonb_array_elements(p_respostas) x where x->>'resposta' is null or x->>'resposta' not in ('conforme','nao_conforme','nao_aplica') or not exists(select 1 from jsonb_array_elements(ver.perguntas) z where z->>'id'=x->>'pergunta_id') or length(coalesce(x->>'observacao',''))>2000) then raise exception 'Resposta inválida'; end if;
 bad:=exists(select 1 from jsonb_array_elements(p_respostas) x where x->>'resposta'='nao_conforme');
 insert into frota.checklists(id,veiculo_id,motorista_id,modelo_versao_id,data,realizado_em,motorista_nome,veiculo_nome,tipo,tem_nc) values(p_id,v.id,drv.id,ver.id,dt,p_realizado,drv.nome,v.tag||' – '||v.marca||' '||v.modelo,v.tipo,bad) on conflict(veiculo_id,data) do nothing;
 if not found then
  if exists(select 1 from frota.checklists where id=p_id and motorista_id=drv.id and veiculo_id=v.id) then return jsonb_build_object('id',p_id,'duplicado',false,'repeticao',true);end if;
  return jsonb_build_object('duplicado',true,'data',dt);
 end if;
 for q in select * from jsonb_array_elements(ver.perguntas) loop
  select x into a from jsonb_array_elements(p_respostas) x where x->>'pergunta_id'=q->>'id';
  insert into frota.checklist_respostas(checklist_id,pergunta_id,pergunta_texto,categoria_nome,ordem,resposta,observacao) values(p_id,(q->>'id')::uuid,q->>'texto',q->>'categoria',(q->>'ordem')::int,a->>'resposta',coalesce(a->>'observacao','')) returning id into rid;
  if a->>'resposta'='nao_conforme' then insert into frota.nao_conformidades(resposta_id,checklist_id) values(rid,p_id); end if;
 end loop;
 return jsonb_build_object('id',p_id,'duplicado',false);
end $$;


notify pgrst, 'reload schema';
