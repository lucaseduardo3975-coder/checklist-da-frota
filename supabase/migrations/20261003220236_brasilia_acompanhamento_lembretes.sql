begin;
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
 project_url text not null check(project_url like 'https://%'),
 supabase_key text not null,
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
revoke all on frota.push_settings,frota.push_subscriptions,frota.push_reminder_deliveries from public,anon,authenticated;
grant all on frota.push_settings,frota.push_subscriptions,frota.push_reminder_deliveries to service_role;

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
revoke all on function frota.register_push_subscription(uuid,text,text,text),frota.claim_daily_reminders(timestamptz) from public,anon,authenticated;
grant execute on function frota.register_push_subscription(uuid,text,text,text),frota.claim_daily_reminders(timestamptz) to service_role;

-- Only the scheduled, server-authenticated function may obtain these exact
-- secrets. No user JWT or public client can execute this function.
create function frota.get_reminder_config() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('public_key',s.public_key,'subject',s.subject,
  'private_key',(select decrypted_secret from vault.decrypted_secrets where name='frota_push_vapid_private'),
  'cron_secret',(select decrypted_secret from vault.decrypted_secrets where name='frota_reminder_cron_key'))
 from frota.push_settings s where s.id;
$$;
revoke all on function frota.get_reminder_config() from public,anon,authenticated;
grant execute on function frota.get_reminder_config() to service_role;
commit;
