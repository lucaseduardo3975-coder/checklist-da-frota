-- Hardening for the earlier installation, only when those objects exist.
-- Authenticated use remains available; no anonymous legacy RPC access.
do $$
declare signature text;
begin
 if to_regclass('public.driver_directory') is not null then
  alter view public.driver_directory set (security_invoker=true);
 end if;
 foreach signature in array array[
  'public.get_vehicle_checklist_questions(uuid)',
  'public.get_vehicles_today()',
  'public.is_admin()',
  'public.submit_daily_checklist(uuid,jsonb)'
 ] loop
  if to_regprocedure(signature) is not null then
   execute 'revoke execute on function '||signature||' from public, anon';
   execute 'grant execute on function '||signature||' to authenticated';
  end if;
 end loop;
 if to_regprocedure('public.handle_new_auth_user()') is not null then
  revoke execute on function public.handle_new_auth_user() from public,anon,authenticated;
 end if;
end $$;
