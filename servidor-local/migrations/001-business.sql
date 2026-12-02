-- Local PostgreSQL; derived from the existing, tested business rules.
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
 select nullif(current_setting('frota.user_id',true),'')::uuid
$$;
revoke all on schema auth from public;
revoke all on function auth.uid() from public;
grant usage on schema auth to frota_client;
grant execute on function auth.uid() to frota_client;
create schema if not exists frota;
grant usage on schema frota to frota_client, frota_service;
-- Checklist da Frota: schema, permissions, atomic submission and private photos.
create schema if not exists private;
revoke all on schema private from public, frota_anonymous, frota_client;
create table frota.administradores (id uuid primary key references auth.users(id) on delete cascade, nome text not null, ativo boolean not null default true);
create table frota.motoristas (id uuid primary key references auth.users(id), nome text not null check(length(trim(nome)) between 2 and 100), ativo boolean not null default true, created_at timestamptz not null default now());
create unique index motoristas_nome_unique on frota.motoristas(lower(trim(nome)));
create table private.pin_credentials (motorista_id uuid primary key references frota.motoristas(id) on delete cascade, salt text not null, hash text not null, attempts int not null default 0, window_start timestamptz not null default now());
create table frota.configuracoes (id boolean primary key default true check(id), empresa text not null default 'Minha empresa', timezone text not null default 'America/Sao_Paulo' check(timezone in ('America/Sao_Paulo','America/Belem','America/Manaus','America/Rio_Branco','America/Noronha')));
insert into frota.configuracoes(id) values(true);
create table frota.categorias (id uuid primary key default gen_random_uuid(), nome text not null check(length(trim(nome))>0), ordem int not null default 0);
create table frota.perguntas (id uuid primary key default gen_random_uuid(), categoria_id uuid not null references frota.categorias(id), texto text not null check(length(trim(texto)) between 2 and 500), ativo boolean not null default true);
create table frota.modelos_checklist (id uuid primary key default gen_random_uuid(), nome text not null check(length(trim(nome))>0), ativo boolean not null default true, created_at timestamptz not null default now());
create table frota.modelo_perguntas (modelo_id uuid not null references frota.modelos_checklist(id) on delete cascade, pergunta_id uuid not null references frota.perguntas(id), ordem int not null default 0, primary key(modelo_id,pergunta_id));
create index modelo_perguntas_ordem_idx on frota.modelo_perguntas(modelo_id,ordem);
create table frota.modelo_versoes (id uuid primary key default gen_random_uuid(), modelo_id uuid not null references frota.modelos_checklist(id), perguntas jsonb not null, created_at timestamptz not null default now());
create index modelo_versoes_recent_idx on frota.modelo_versoes(modelo_id,created_at desc);
create table frota.veiculos (id uuid primary key default gen_random_uuid(), tag text not null unique check(length(trim(tag))>0), placa text not null default '', tipo text not null check(tipo in ('Caminhão','Carreta','Munck','Caminhonete','Máquina')), marca text not null default '', modelo text not null, modelo_checklist_id uuid references frota.modelos_checklist(id), ativo boolean not null default true, created_at timestamptz not null default now());
create unique index veiculos_placa_unique on frota.veiculos(upper(placa)) where placa<>'';
create table frota.checklists (id uuid primary key, veiculo_id uuid not null references frota.veiculos(id), motorista_id uuid not null references frota.motoristas(id), modelo_versao_id uuid not null references frota.modelo_versoes(id), data date not null, realizado_em timestamptz not null, recebido_em timestamptz not null default now(), motorista_nome text not null, veiculo_nome text not null, tipo text not null, tem_nc boolean not null default false, unique(veiculo_id,data));
create index checklists_periodo_idx on frota.checklists(data desc,veiculo_id);
create index checklists_motorista_idx on frota.checklists(motorista_id,data desc);
create table frota.checklist_respostas (id uuid primary key default gen_random_uuid(), checklist_id uuid not null references frota.checklists(id) on delete cascade, pergunta_id uuid not null references frota.perguntas(id), pergunta_texto text not null, categoria_nome text not null, ordem int not null, resposta text not null check(resposta in ('conforme','nao_conforme','nao_aplica')), observacao text not null default '' check(length(observacao)<=2000), unique(checklist_id,pergunta_id));
create index checklist_respostas_parent_idx on frota.checklist_respostas(checklist_id);
create table frota.checklist_fotos (id uuid primary key, checklist_id uuid not null references frota.checklists(id), pergunta_id uuid not null references frota.perguntas(id), caminho text not null unique, created_at timestamptz not null default now(), foreign key(checklist_id,pergunta_id) references frota.checklist_respostas(checklist_id,pergunta_id));
create table frota.nao_conformidades (id uuid primary key default gen_random_uuid(), resposta_id uuid not null unique references frota.checklist_respostas(id), checklist_id uuid not null references frota.checklists(id), status text not null default 'pendente' check(status in ('pendente','em_verificacao','resolvida')), nota text not null default '' check(length(nota)<=2000), atualizado_por uuid references frota.administradores(id), atualizado_em timestamptz not null default now());
create index nao_conformidades_status_idx on frota.nao_conformidades(status,checklist_id);
create table frota.nc_eventos(id uuid primary key default gen_random_uuid(), nc_id uuid not null references frota.nao_conformidades(id), status text not null, nota text not null, autor_id uuid references frota.administradores(id), created_at timestamptz not null default now());

create function frota.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from frota.administradores where id=auth.uid() and ativo)$$;
create function frota.is_driver() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from frota.motoristas where id=auth.uid() and ativo)$$;
create function frota.is_member() returns boolean language sql stable security definer set search_path='' as $$select frota.is_admin() or frota.is_driver()$$;
create function frota.can_read_checklist(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select frota.is_admin() or (frota.is_driver() and exists(select 1 from frota.checklists where id=p_id and motorista_id=auth.uid()))$$;

-- No public access, and no direct driver writes. Security-definer commands validate every input.
do $$declare t text; begin
 foreach t in array array['administradores','motoristas','configuracoes','categorias','perguntas','modelos_checklist','modelo_perguntas','modelo_versoes','veiculos','checklists','checklist_respostas','checklist_fotos','nao_conformidades','nc_eventos'] loop
 execute format('alter table frota.%I enable row level security',t);
 execute format('revoke all on frota.%I from frota_anonymous, frota_client',t);
 execute format('grant select on frota.%I to frota_client',t);
 end loop;
 foreach t in array array['configuracoes','categorias','perguntas','modelos_checklist','modelo_perguntas','veiculos'] loop
 execute format('grant insert,update,delete on frota.%I to frota_client',t);
 execute format('create policy admin_write on frota.%I for all to frota_client using (frota.is_admin()) with check(frota.is_admin())',t);
 execute format('create policy member_read on frota.%I for select to frota_client using(frota.is_member())',t);
 end loop;
end $$;
create policy admin_read on frota.administradores for select to frota_client using(id=auth.uid() and ativo);
create policy driver_profile on frota.motoristas for select to frota_client using(frota.is_admin() or (id=auth.uid() and ativo));
create policy versions_read on frota.modelo_versoes for select to frota_client using(frota.is_member());
create policy checklist_read on frota.checklists for select to frota_client using(frota.can_read_checklist(id));
create policy answer_read on frota.checklist_respostas for select to frota_client using(frota.can_read_checklist(checklist_id));
create policy photos_read on frota.checklist_fotos for select to frota_client using(frota.can_read_checklist(checklist_id));
create policy nc_read on frota.nao_conformidades for select to frota_client using(frota.is_admin());
create policy events_read on frota.nc_eventos for select to frota_client using(frota.is_admin());

create function frota.publish_template(p_modelo uuid,p_perguntas uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; items jsonb; begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 if not exists(select 1 from frota.modelos_checklist where id=p_modelo and ativo) then raise exception 'Modelo inválido'; end if;
 if coalesce(cardinality(p_perguntas),0)=0 then raise exception 'Vincule ao menos uma pergunta'; end if;
 if (select count(distinct x) from unnest(p_perguntas) x)<>cardinality(p_perguntas) then raise exception 'Perguntas repetidas'; end if;
 if (select count(*) from frota.perguntas where id=any(p_perguntas) and ativo)<>cardinality(p_perguntas) then raise exception 'Pergunta inválida'; end if;
 delete from frota.modelo_perguntas where modelo_id=p_modelo;
 insert into frota.modelo_perguntas(modelo_id,pergunta_id,ordem) select p_modelo,x,n::int from unnest(p_perguntas) with ordinality a(x,n);
 select jsonb_agg(jsonb_build_object('id',p.id,'texto',p.texto,'categoria',c.nome,'categoria_id',c.id,'ordem',mp.ordem) order by mp.ordem) into items from frota.modelo_perguntas mp join frota.perguntas p on p.id=mp.pergunta_id join frota.categorias c on c.id=p.categoria_id where mp.modelo_id=p_modelo;
 insert into frota.modelo_versoes(modelo_id,perguntas) values(p_modelo,items) returning id into v;
 return v; end $$;

-- Only status metadata is shared between drivers, never answers or observations.
create function frota.daily_status(p_day date default null) returns table(id uuid,veiculo_id uuid,motorista_nome text,realizado_em timestamptz,data date,tem_nc boolean) language sql stable security definer set search_path='' as $$
 select c.id,c.veiculo_id,c.motorista_nome,c.realizado_em,c.data,c.tem_nc from frota.checklists c where frota.is_member() and c.data=coalesce(p_day,(now() at time zone (select timezone from frota.configuracoes where id))::date) $$;

create function frota.submit_checklist(p_id uuid,p_veiculo uuid,p_versao uuid,p_realizado timestamptz,p_respostas jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare drv frota.motoristas; v frota.veiculos; ver frota.modelo_versoes; dt date; a jsonb; q jsonb; rid uuid; existing frota.checklists; bad boolean;
begin
 select * into drv from frota.motoristas where id=auth.uid() and ativo;
 if drv.id is null then raise exception 'Motorista sem acesso'; end if;
 select * into existing from frota.checklists where id=p_id;
 if found then
  if existing.motorista_id<>drv.id or existing.veiculo_id<>p_veiculo then raise exception 'Identificador inválido'; end if;
  return jsonb_build_object('id',existing.id,'duplicado',false,'repeticao',true);
 end if;
 if p_realizado>now()+interval '5 minutes' or p_realizado<now()-interval '7 days' then raise exception 'Data fora do prazo de sincronização de 7 dias'; end if;
 dt:=(p_realizado at time zone (select timezone from frota.configuracoes where id))::date;
 select * into v from frota.veiculos where id=p_veiculo and ativo;
 if v.id is null then raise exception 'Veículo inativo ou inexistente'; end if;
 select * into ver from frota.modelo_versoes where id=p_versao and modelo_id=v.modelo_checklist_id;
 if ver.id is null then raise exception 'Modelo alterado: solicite verificação ao administrador'; end if;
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

create function frota.update_nc(p_id uuid,p_status text,p_nota text default '') returns void language plpgsql security definer set search_path='' as $$begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 if p_status not in ('pendente','em_verificacao','resolvida') then raise exception 'Status inválido'; end if;
 update frota.nao_conformidades set status=p_status,nota=p_nota,atualizado_em=now(),atualizado_por=auth.uid() where id=p_id;
 if not found then raise exception 'Não conformidade inexistente'; end if;
 insert into frota.nc_eventos(nc_id,status,nota,autor_id) values(p_id,p_status,p_nota,auth.uid());
end $$;

-- Service-only PIN operations. Salted PBKDF2 hashes are never exposed through public tables.
create function frota.pin_attempt(p_nome text) returns jsonb language plpgsql security definer set search_path='' as $$
declare d frota.motoristas; c private.pin_credentials; begin
 select * into d from frota.motoristas where lower(trim(nome))=lower(trim(p_nome)) and ativo;
 if not found then return null; end if;
 select * into c from private.pin_credentials where motorista_id=d.id for update;
 if not found then return null; end if;
 if c.window_start<now()-interval '15 minutes' then c.attempts:=0;c.window_start:=now();end if;
 if c.attempts>=5 then return null; end if;
 update private.pin_credentials set attempts=c.attempts+1,window_start=c.window_start where motorista_id=d.id;
 return jsonb_build_object('id',d.id,'salt',c.salt,'hash',c.hash);
end $$;
create function frota.pin_success(p_id uuid) returns void language sql security definer set search_path='' as $$update private.pin_credentials set attempts=0,window_start=now() where motorista_id=p_id$$;
create function frota.save_driver(p_id uuid,p_nome text,p_ativo boolean,p_salt text default null,p_hash text default null) returns void language plpgsql security definer set search_path='' as $$begin
 insert into frota.motoristas(id,nome,ativo) values(p_id,trim(p_nome),p_ativo) on conflict(id) do update set nome=excluded.nome,ativo=excluded.ativo;
 if p_salt is not null and p_hash is not null then insert into private.pin_credentials(motorista_id,salt,hash) values(p_id,p_salt,p_hash) on conflict(motorista_id) do update set salt=excluded.salt,hash=excluded.hash,attempts=0,window_start=now();end if;
end $$;

-- Reset default PUBLIC execute grant for every app function.
revoke all on function frota.is_admin(),frota.is_driver(),frota.is_member(),frota.can_read_checklist(uuid),frota.publish_template(uuid,uuid[]),frota.daily_status(date),frota.submit_checklist(uuid,uuid,uuid,timestamptz,jsonb),frota.update_nc(uuid,text,text),frota.pin_attempt(text),frota.pin_success(uuid),frota.save_driver(uuid,text,boolean,text,text) from public,frota_anonymous,frota_client;
grant execute on function frota.is_admin(),frota.is_driver(),frota.is_member(),frota.can_read_checklist(uuid),frota.publish_template(uuid,uuid[]),frota.daily_status(date),frota.submit_checklist(uuid,uuid,uuid,timestamptz,jsonb),frota.update_nc(uuid,text,text) to frota_client;
grant execute on function frota.pin_attempt(text),frota.pin_success(uuid),frota.save_driver(uuid,text,boolean,text,text),frota.is_admin() to frota_service;


set local lock_timeout = '10s';
-- Additive update to the existing frota schema. No existing history is deleted.
alter table frota.categorias add column ativo boolean not null default true;
do $$ declare t text; begin
 foreach t in array array['motoristas','veiculos','categorias','perguntas','modelos_checklist'] loop
  execute format('alter table frota.%I add column inativado_em timestamptz',t);
  execute format('revoke delete on frota.%I from frota_client',t);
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
revoke all on function frota.retire_catalog_item(text,uuid) from public,frota_anonymous;
grant execute on function frota.retire_catalog_item(text,uuid) to frota_client;
revoke all on function private.lock_frota_catalog(),private.stamp_frota_inactive(),private.prune_inactive_frota_questions() from public,frota_anonymous,frota_client;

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



-- Permanent vehicle deletion. Files are removed through the Storage API by delete-vehicle.
create table if not exists frota.deleted_photo_jobs(caminho text primary key, created_at timestamptz not null default now());
alter table frota.deleted_photo_jobs enable row level security;
revoke all on frota.deleted_photo_jobs from public,frota_anonymous,frota_client;
grant all on frota.deleted_photo_jobs to frota_service;
create or replace function frota.purge_vehicle(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ids uuid[];
begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724719,1);
 if not exists(select 1 from frota.veiculos where id=p_id) then raise exception 'Veículo não encontrado'; end if;
 select coalesce(array_agg(id),'{}'::uuid[]) into ids from frota.checklists where veiculo_id=p_id;

 delete from frota.nc_eventos where nc_id in(select id from frota.nao_conformidades where checklist_id=any(ids));
 delete from frota.nao_conformidades where checklist_id=any(ids);
 delete from frota.checklist_fotos where checklist_id=any(ids);
 delete from frota.checklist_respostas where checklist_id=any(ids);
 delete from frota.checklists where id=any(ids);
 delete from frota.veiculos where id=p_id;
 return jsonb_build_object('action','deleted');
end $$;
revoke all on function frota.purge_vehicle(uuid) from public,frota_anonymous,frota_client;
grant execute on function frota.purge_vehicle(uuid) to frota_service;
create or replace function frota.retire_catalog_item(p_entity text,p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare record_data jsonb; linked boolean:=false;
begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 if p_entity is null or p_entity not in ('modelos_checklist','perguntas','categorias','motoristas','veiculos') then raise exception 'Cadastro inválido'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724719,1);
 execute format('select to_jsonb(t) from frota.%I t where id=$1 for update',p_entity) into record_data using p_id;
 if record_data is null then raise exception 'Cadastro não encontrado. Atualize a lista.'; end if;
 if p_entity='veiculos' then return frota.purge_vehicle(p_id); end if;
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


set local lock_timeout='10s';
-- Only configuration is normalized. Historical timestamps, dates and answers
-- are never rewritten by this migration.
update frota.configuracoes set timezone='America/Sao_Paulo' where timezone is distinct from 'America/Sao_Paulo';
alter table frota.configuracoes alter column timezone set default 'America/Sao_Paulo';
alter table frota.configuracoes drop constraint if exists configuracoes_timezone_check;
alter table frota.configuracoes add constraint configuracoes_timezone_check check(timezone='America/Sao_Paulo');

create table frota.push_settings(
 id boolean primary key default true check(id),
 public_key text not null,
 subject text not null check(subject like 'https://%'),
 enabled boolean not null default false
);
create table frota.push_subscriptions(
 motorista_id uuid primary key references frota.motoristas(id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 20 and 2048 and endpoint like 'https://%'),
 p256dh text not null check(length(p256dh) between 80 and 100),
 auth text not null check(length(auth) between 20 and 30),
 updated_at timestamptz not null default clock_timestamp()
);
create table frota.push_reminder_deliveries(
 motorista_id uuid not null references frota.motoristas(id) on delete cascade,
 dia date not null,
 status text not null default 'claimed' check(status in ('claimed','accepted','failed','skipped')),
 attempted_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 error_code text,
 primary key(motorista_id,dia)
);
create index push_reminder_deliveries_day_idx on frota.push_reminder_deliveries(dia);
alter table frota.push_settings enable row level security;
alter table frota.push_subscriptions enable row level security;
alter table frota.push_reminder_deliveries enable row level security;
-- These tables contain device capabilities and are service-only, not exposed
-- through end-user policies. The Edge Function verifies the user with Auth.
revoke all on frota.push_settings,frota.push_subscriptions,frota.push_reminder_deliveries from public,frota_anonymous,frota_client;
grant all on frota.push_settings,frota.push_subscriptions,frota.push_reminder_deliveries to frota_service;

create function frota.register_push_subscription(p_driver uuid,p_endpoint text,p_p256dh text,p_auth text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from frota.motoristas where id=p_driver and ativo) then raise exception 'Motorista inativo'; end if;
 -- A shared phone may move to another logged-in driver, but only the same
 -- endpoint AND its secret auth key can replace the existing device record.
 delete from frota.push_subscriptions where endpoint=p_endpoint and p256dh=p_p256dh and auth=p_auth and motorista_id<>p_driver;
 insert into frota.push_subscriptions(motorista_id,endpoint,p256dh,auth)
 values(p_driver,p_endpoint,p_p256dh,p_auth)
 on conflict(motorista_id) do update set endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,updated_at=clock_timestamp();
end $$;

create function frota.claim_daily_reminders(p_at timestamptz default clock_timestamp())
returns table(motorista_id uuid,dia date,endpoint text,p256dh text,auth text)
language sql volatile security invoker set search_path='' as $$
 with moment as(select p_at at time zone 'America/Sao_Paulo' as local_at),
 claimed as(
  insert into frota.push_reminder_deliveries as delivery(motorista_id,dia,attempted_at)
  select s.motorista_id,m.local_at::date,p_at from frota.push_subscriptions s
  join frota.motoristas d on d.id=s.motorista_id and d.ativo
  cross join moment m
  where m.local_at::time>=time '08:00' and m.local_at::time<time '08:10'
    and exists(select 1 from frota.push_settings where id and enabled)
  on conflict(motorista_id,dia) do nothing
  returning delivery.motorista_id,delivery.dia
 )
 select c.motorista_id,c.dia,s.endpoint,s.p256dh,s.auth from claimed c join frota.push_subscriptions s on s.motorista_id=c.motorista_id;
$$;
revoke all on function frota.register_push_subscription(uuid,text,text,text),frota.claim_daily_reminders(timestamptz) from public,frota_anonymous,frota_client;
grant execute on function frota.register_push_subscription(uuid,text,text,text),frota.claim_daily_reminders(timestamptz) to frota_service;


create index perguntas_categoria_idx on frota.perguntas(categoria_id);
create index veiculos_modelo_idx on frota.veiculos(modelo_checklist_id);
create index respostas_pergunta_idx on frota.checklist_respostas(pergunta_id);
create index fotos_parent_idx on frota.checklist_fotos(checklist_id,pergunta_id);
create index nc_checklist_idx on frota.nao_conformidades(checklist_id);
create index eventos_nc_idx on frota.nc_eventos(nc_id);
create index modelo_perguntas_pergunta_idx on frota.modelo_perguntas(pergunta_id);
create index checklists_versao_idx on frota.checklists(modelo_versao_id);
create index nc_autor_idx on frota.nao_conformidades(atualizado_por);
create index eventos_autor_idx on frota.nc_eventos(autor_id);
