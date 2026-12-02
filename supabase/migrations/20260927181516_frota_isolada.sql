create schema if not exists frota;
grant usage on schema frota to authenticated, service_role;
-- Checklist da Frota: schema, permissions, atomic submission and private photos.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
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
 execute format('revoke all on frota.%I from anon, authenticated',t);
 execute format('grant select on frota.%I to authenticated',t);
 end loop;
 foreach t in array array['configuracoes','categorias','perguntas','modelos_checklist','modelo_perguntas','veiculos'] loop
 execute format('grant insert,update,delete on frota.%I to authenticated',t);
 execute format('create policy admin_write on frota.%I for all to authenticated using (frota.is_admin()) with check(frota.is_admin())',t);
 execute format('create policy member_read on frota.%I for select to authenticated using(frota.is_member())',t);
 end loop;
end $$;
create policy admin_read on frota.administradores for select to authenticated using(id=auth.uid() and ativo);
create policy driver_profile on frota.motoristas for select to authenticated using(frota.is_admin() or (id=auth.uid() and ativo));
create policy versions_read on frota.modelo_versoes for select to authenticated using(frota.is_member());
create policy checklist_read on frota.checklists for select to authenticated using(frota.can_read_checklist(id));
create policy answer_read on frota.checklist_respostas for select to authenticated using(frota.can_read_checklist(checklist_id));
create policy photos_read on frota.checklist_fotos for select to authenticated using(frota.can_read_checklist(checklist_id));
create policy nc_read on frota.nao_conformidades for select to authenticated using(frota.is_admin());
create policy events_read on frota.nc_eventos for select to authenticated using(frota.is_admin());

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
revoke all on function frota.is_admin(),frota.is_driver(),frota.is_member(),frota.can_read_checklist(uuid),frota.publish_template(uuid,uuid[]),frota.daily_status(date),frota.submit_checklist(uuid,uuid,uuid,timestamptz,jsonb),frota.update_nc(uuid,text,text),frota.pin_attempt(text),frota.pin_success(uuid),frota.save_driver(uuid,text,boolean,text,text) from public,anon,authenticated;
grant execute on function frota.is_admin(),frota.is_driver(),frota.is_member(),frota.can_read_checklist(uuid),frota.publish_template(uuid,uuid[]),frota.daily_status(date),frota.submit_checklist(uuid,uuid,uuid,timestamptz,jsonb),frota.update_nc(uuid,text,text) to authenticated;
grant execute on function frota.pin_attempt(text),frota.pin_success(uuid),frota.save_driver(uuid,text,boolean,text,text),frota.is_admin() to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('checklist-fotos','checklist-fotos',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
create policy fleet_photo_read on storage.objects for select to authenticated using(bucket_id='checklist-fotos' and exists(select 1 from frota.checklist_fotos f where f.caminho=name and frota.can_read_checklist(f.checklist_id)));
create policy fleet_photo_insert on storage.objects for insert to authenticated with check(bucket_id='checklist-fotos' and frota.is_driver() and (storage.foldername(name))[1]=auth.uid()::text and exists(select 1 from frota.checklists c where c.id::text=(storage.foldername(name))[2] and c.motorista_id=auth.uid()));
-- Metadata is registered only after an object was actually uploaded.
create function frota.register_photo(p_id uuid,p_checklist uuid,p_pergunta uuid,p_caminho text) returns void language plpgsql security definer set search_path='' as $$begin
 if not frota.is_driver() or not exists(select 1 from frota.checklists where id=p_checklist and motorista_id=auth.uid()) then raise exception 'Acesso negado';end if;
 if p_caminho<>auth.uid()::text||'/'||p_checklist::text||'/'||p_id::text then raise exception 'Caminho inválido';end if;
 if not exists(select 1 from storage.objects where bucket_id='checklist-fotos' and name=p_caminho) then raise exception 'Foto ainda não enviada'; end if;
 insert into frota.checklist_fotos(id,checklist_id,pergunta_id,caminho) values(p_id,p_checklist,p_pergunta,p_caminho) on conflict(id) do nothing;
end $$;
revoke all on function frota.register_photo(uuid,uuid,uuid,text) from public,anon;
grant execute on function frota.register_photo(uuid,uuid,uuid,text) to authenticated;

alter table private.pin_credentials enable row level security;
grant all on all tables in schema frota to service_role;
grant all on all sequences in schema frota to service_role;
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
-- Add the isolated app schema to the standard API schemas.
alter role authenticator set pgrst.db_schemas = 'public, storage, graphql_public, frota';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
