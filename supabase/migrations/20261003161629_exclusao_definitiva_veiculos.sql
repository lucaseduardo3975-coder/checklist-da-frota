-- Permanent vehicle deletion. Files are removed through the Storage API by delete-vehicle.
create table if not exists frota.deleted_photo_jobs(caminho text primary key, created_at timestamptz not null default now());
alter table frota.deleted_photo_jobs enable row level security;
revoke all on frota.deleted_photo_jobs from public,anon,authenticated;
grant all on frota.deleted_photo_jobs to service_role;
create or replace function frota.purge_vehicle(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ids uuid[];
begin
 perform pg_catalog.pg_advisory_xact_lock(724719,1);
 if not exists(select 1 from frota.veiculos where id=p_id) then raise exception 'Veículo não encontrado'; end if;
 select coalesce(array_agg(id),'{}'::uuid[]) into ids from frota.checklists where veiculo_id=p_id;
 insert into frota.deleted_photo_jobs(caminho) select caminho from frota.checklist_fotos where checklist_id=any(ids) on conflict do nothing;
 delete from frota.nc_eventos where nc_id in(select id from frota.nao_conformidades where checklist_id=any(ids));
 delete from frota.nao_conformidades where checklist_id=any(ids);
 delete from frota.checklist_fotos where checklist_id=any(ids);
 delete from frota.checklist_respostas where checklist_id=any(ids);
 delete from frota.checklists where id=any(ids);
 delete from frota.veiculos where id=p_id;
 return jsonb_build_object('action','deleted');
end $$;
revoke all on function frota.purge_vehicle(uuid) from public,anon,authenticated;
grant execute on function frota.purge_vehicle(uuid) to service_role;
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

notify pgrst,'reload schema';
