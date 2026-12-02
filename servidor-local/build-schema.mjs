// Preserve the existing checklist rules and history snapshots without depending
// on Supabase services. Run only when updating the distributable schema.
import {readFileSync, writeFileSync} from 'node:fs';
const read = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
let base = read('20260927181516_frota_isolada.sql');
base = base.slice(0, base.indexOf('insert into storage.buckets'));
base = base.replace("create schema if not exists frota;", () => `create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
 select nullif(current_setting('frota.user_id',true),'')::uuid
$$;
revoke all on schema auth from public;
revoke all on function auth.uid() from public;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create schema if not exists frota;`);
const safe = read('20260928072558_exclusao_segura.sql');
let permanent = read('20261003161629_exclusao_definitiva_veiculos.sql');
permanent = permanent.replace('begin\n perform pg_catalog.pg_advisory_xact_lock(724719,1);', "begin\n if not frota.is_admin() then raise exception 'Acesso negado'; end if;\n perform pg_catalog.pg_advisory_xact_lock(724719,1);");
// Photo bytes live in PostgreSQL, and cascade with their metadata. No external
// Storage deletion queue or cloud credentials are required.
permanent = permanent.replace(/ insert into frota.deleted_photo_jobs[^;]+;/, '');
let reminders = read('20261003220236_brasilia_acompanhamento_lembretes.sql');
reminders = reminders.slice(0, reminders.indexOf('-- Only the scheduled'));
reminders = reminders.replace(/\bbegin;\s*/, '').replace(' project_url text not null check(project_url like \'https://%\'),\n supabase_key text not null,\n', '');
const indexes = read('20260927181516_frota_isolada.sql').split('create index perguntas_categoria_idx')[1].split('-- Add the isolated')[0];
let sql = [base, safe, permanent, reminders, 'create index perguntas_categoria_idx'+indexes].join('\n');
sql = sql.replace(/\bauthenticated\b/g,'frota_client').replace(/\bservice_role\b/g,'frota_service').replace(/\banon\b/g,'frota_anonymous');
sql = sql.replace(/^notify pgrst[^;]+;\s*$/gm,'');
writeFileSync(new URL('migrations/001-business.sql',import.meta.url), '-- Local PostgreSQL; derived from the existing, tested business rules.\n'+sql);
console.log('Local business schema generated.');
