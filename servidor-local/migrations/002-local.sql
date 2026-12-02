-- Passwords, sessions and photos never leave PostgreSQL through table endpoints.
create table private.accounts(
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('admin','driver')),
 login_name text not null,
 password_hash text not null,
 unique(role,login_name)
);
create table private.sessions(
 token_hash text primary key,
 user_id uuid not null references private.accounts(user_id) on delete cascade,
 remember boolean not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null
);
create index sessions_user_idx on private.sessions(user_id);
create index sessions_expiry_idx on private.sessions(expires_at);
create table private.login_attempts(
 key text primary key,
 attempts integer not null default 1,
 window_start timestamptz not null default now()
);
create table private.photo_contents(
 id uuid primary key references frota.checklist_fotos(id) on delete cascade,
 content_type text not null check(content_type in ('image/jpeg','image/png','image/webp')),
 body bytea not null check(octet_length(body) between 1 and 5242880),
 digest text not null
);
create table private.local_version(id boolean primary key default true check(id), version integer not null);
insert into private.local_version(version) values(1);
revoke all on schema private from public;
revoke all on all tables in schema private from public, frota_client, frota_anonymous;
grant usage on schema private,auth to frota_runtime;
grant select,insert,update,delete on private.accounts,private.sessions,private.login_attempts to frota_runtime;
grant select on private.local_version to frota_runtime;
grant insert on auth.users to frota_runtime;

-- Only the API role can invoke this privileged query. The endpoint performs
-- role checks before opening a transaction, and the SQL checks them again.
create or replace function frota.save_driver(p_id uuid,p_nome text,p_ativo boolean,p_salt text default null,p_hash text default null)
returns void language plpgsql security definer set search_path='' as $$begin
 if not frota.is_admin() then raise exception 'Acesso negado'; end if;
 insert into frota.motoristas(id,nome,ativo) values(p_id,trim(p_nome),p_ativo)
 on conflict(id) do update set nome=excluded.nome,ativo=excluded.ativo;
end $$;
grant execute on function frota.save_driver(uuid,text,boolean,text,text) to frota_runtime;

create function frota.store_local_photo(p_id uuid,p_checklist uuid,p_pergunta uuid,p_type text,p_bytes bytea,p_digest text)
returns void language plpgsql security definer set search_path='' as $$
declare previous private.photo_contents;
begin
 perform pg_advisory_xact_lock_shared(724719,1);
 if not frota.is_driver() or not exists(select 1 from frota.checklists where id=p_checklist and motorista_id=auth.uid()) then raise exception 'Acesso negado';end if;
 perform 1 from frota.checklist_respostas where checklist_id=p_checklist and pergunta_id=p_pergunta for update;
 if not found then raise exception 'Pergunta não pertence ao checklist';end if;
 select * into previous from private.photo_contents where id=p_id;
 if found then
  if previous.digest<>p_digest or not exists(select 1 from frota.checklist_fotos where id=p_id and checklist_id=p_checklist and pergunta_id=p_pergunta) then raise exception 'Identificador de foto já utilizado';end if;
  return;
 end if;
 if (select count(*) from frota.checklist_fotos where checklist_id=p_checklist and pergunta_id=p_pergunta)>=3 then raise exception 'Limite de 3 fotos por pergunta';end if;
 insert into frota.checklist_fotos(id,checklist_id,pergunta_id,caminho) values(p_id,p_checklist,p_pergunta,auth.uid()::text||'/'||p_checklist::text||'/'||p_id::text);
 insert into private.photo_contents(id,content_type,body,digest) values(p_id,p_type,p_bytes,p_digest);
end $$;
create function frota.read_local_photo(p_id uuid) returns table(content_type text,body bytea)
language sql stable security definer set search_path='' as $$
 select b.content_type,b.body from private.photo_contents b join frota.checklist_fotos f on f.id=b.id
 where f.id=p_id and frota.can_read_checklist(f.checklist_id)
$$;
revoke all on function frota.store_local_photo(uuid,uuid,uuid,text,bytea,text),frota.read_local_photo(uuid) from public;
grant execute on function frota.store_local_photo(uuid,uuid,uuid,text,bytea,text),frota.read_local_photo(uuid) to frota_runtime;

-- Local API/scheduler privileges, with no direct client/public table access.
grant select,insert,update,delete on frota.push_settings,frota.push_subscriptions,frota.push_reminder_deliveries to frota_runtime;
create policy runtime_push_settings on frota.push_settings to frota_runtime using(true) with check(true);
create policy runtime_push_subscriptions on frota.push_subscriptions to frota_runtime using(true) with check(true);
create policy runtime_push_deliveries on frota.push_reminder_deliveries to frota_runtime using(true) with check(true);
grant execute on function frota.register_push_subscription(uuid,text,text,text),frota.claim_daily_reminders(timestamptz) to frota_runtime;

-- Claim uses a private profile check instead of RLS-filtered driver rows.
create or replace function frota.claim_daily_reminders(p_at timestamptz default clock_timestamp())
returns table(motorista_id uuid,dia date,endpoint text,p256dh text,auth text)
language sql volatile security definer set search_path='' as $$
 with moment as(select p_at at time zone 'America/Sao_Paulo' as local_at),
 claimed as(
  insert into frota.push_reminder_deliveries as delivery(motorista_id,dia,attempted_at)
  select s.motorista_id,m.local_at::date,p_at from frota.push_subscriptions s
  join frota.motoristas d on d.id=s.motorista_id and d.ativo cross join moment m
  where m.local_at::time>=time '08:00' and m.local_at::time<time '08:10'
   and exists(select 1 from frota.push_settings where id and enabled)
  on conflict(motorista_id,dia) do nothing returning delivery.motorista_id,delivery.dia
 ) select c.motorista_id,c.dia,s.endpoint,s.p256dh,s.auth
 from claimed c join frota.push_subscriptions s on s.motorista_id=c.motorista_id;
$$;
revoke all on function frota.claim_daily_reminders(timestamptz) from public,frota_client;
grant execute on function frota.claim_daily_reminders(timestamptz) to frota_runtime;
create function frota.reminder_still_active(p_id uuid,p_endpoint text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from frota.motoristas d join frota.push_subscriptions s on s.motorista_id=d.id where d.id=p_id and d.ativo and s.endpoint=p_endpoint)
$$;
revoke all on function frota.reminder_still_active(uuid,text) from public;
grant execute on function frota.reminder_still_active(uuid,text) to frota_runtime;
