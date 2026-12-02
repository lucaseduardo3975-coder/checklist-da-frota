-- Apply after the notification migration, Vault setup and Edge Function deploy.
-- Idempotent job name; never creates a second schedule for this reminder.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function private.invoke_frota_reminder() returns bigint
language plpgsql security definer set search_path='' as $$
declare settings frota.push_settings; secret text; local_at timestamp; request_id bigint;
begin
 local_at:=clock_timestamp() at time zone 'America/Sao_Paulo';
 if local_at::time<time '08:00' or local_at::time>=time '08:10' then return null; end if;
 select * into settings from frota.push_settings where id and enabled;
 if not found then return null; end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='frota_reminder_cron_key';
 if secret is null then raise exception 'Chave da agenda indisponível'; end if;
 select net.http_post(
  url:=settings.project_url||'/functions/v1/daily-checklist-reminder',
  headers:=jsonb_build_object('Content-Type','application/json','apikey',settings.supabase_key,'x-frota-cron-secret',secret),
  body:='{}'::jsonb,timeout_milliseconds:=60000
 ) into request_id;
 return request_id;
end $$;
revoke all on function private.invoke_frota_reminder() from public,anon,authenticated,service_role;
-- Hourly checks use the IANA zone inside the function instead of a fixed UTC
-- offset. Only the 08:00 Brasilia check makes a network call.
select cron.schedule('frota-lembrete-diario-08h-brasilia','0 * * * *','select private.invoke_frota_reminder();');
