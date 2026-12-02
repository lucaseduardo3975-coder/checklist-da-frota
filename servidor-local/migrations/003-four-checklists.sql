-- COTREL: four committed checklists per driver/vehicle/Brasilia day.
-- Preserves all historical rows, photos and IDs, including days already above four.
-- Caller applies this entire file in one transaction.
select pg_catalog.pg_advisory_xact_lock(724719,1);
alter table frota.checklists drop constraint if exists checklists_veiculo_id_data_key;
create index if not exists checklists_driver_vehicle_time_idx on frota.checklists(motorista_id,veiculo_id,realizado_em);

create or replace function frota.submit_checklist(p_id uuid,p_veiculo uuid,p_versao uuid,p_realizado timestamptz,p_respostas jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare drv frota.motoristas; v frota.veiculos; ver frota.modelo_versoes; dt date; a jsonb; q jsonb; rid uuid; existing frota.checklists; bad boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock_shared(724719,1);
 select * into drv from frota.motoristas where id=auth.uid() and ativo;
 if drv.id is null then raise exception 'Motorista sem acesso'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724720,pg_catalog.hashtext(p_id::text));
 select * into existing from frota.checklists where id=p_id;
 if found then
  if existing.motorista_id<>drv.id or existing.veiculo_id<>p_veiculo then raise exception 'Identificador inválido'; end if;
  return jsonb_build_object('id',existing.id,'duplicado',false,'repeticao',true);
 end if;
 if p_realizado>now()+interval '5 minutes' or p_realizado<now()-interval '7 days' then raise exception 'Data fora do prazo de sincronização de 7 dias'; end if;
 dt:=(p_realizado at time zone 'America/Sao_Paulo')::date;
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
 perform pg_catalog.pg_advisory_xact_lock(724721,pg_catalog.hashtext(drv.id::text||':'||p_veiculo::text||':'||dt::text));
 if (select count(*) from frota.checklists where motorista_id=drv.id and veiculo_id=p_veiculo and realizado_em >= (dt::timestamp at time zone 'America/Sao_Paulo') and realizado_em < ((dt+1)::timestamp at time zone 'America/Sao_Paulo'))>=4 then
  return jsonb_build_object('duplicado',true,'motivo','limite_diario','limite',4,'data',dt);
 end if;
 bad:=exists(select 1 from jsonb_array_elements(p_respostas) x where x->>'resposta'='nao_conforme');
 insert into frota.checklists(id,veiculo_id,motorista_id,modelo_versao_id,data,realizado_em,motorista_nome,veiculo_nome,tipo,tem_nc) values(p_id,v.id,drv.id,ver.id,dt,p_realizado,drv.nome,v.tag||' – '||v.marca||' '||v.modelo,v.tipo,bad) on conflict(id) do nothing;
 if not found then
  if exists(select 1 from frota.checklists where id=p_id and motorista_id=drv.id and veiculo_id=v.id) then return jsonb_build_object('id',p_id,'duplicado',false,'repeticao',true);end if;
  raise exception 'Identificador inválido';
 end if;
 for q in select * from jsonb_array_elements(ver.perguntas) loop
  select x into a from jsonb_array_elements(p_respostas) x where x->>'pergunta_id'=q->>'id';
  insert into frota.checklist_respostas(checklist_id,pergunta_id,pergunta_texto,categoria_nome,ordem,resposta,observacao) values(p_id,(q->>'id')::uuid,q->>'texto',q->>'categoria',(q->>'ordem')::int,a->>'resposta',coalesce(a->>'observacao','')) returning id into rid;
  if a->>'resposta'='nao_conforme' then insert into frota.nao_conformidades(resposta_id,checklist_id) values(rid,p_id); end if;
 end loop;
 return jsonb_build_object('id',p_id,'duplicado',false);
end $$;
