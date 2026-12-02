-- Preserve existing account roles; never read authorization from editable metadata.
do $migration$begin
if to_regprocedure('public.handle_new_auth_user()') is not null then
 execute $sql$create or replace function public.handle_new_auth_user() returns trigger language plpgsql security definer set search_path='' as $fn$
 begin
 insert into public.profiles(id,name,login_email,role) values(new.id,coalesce(new.raw_user_meta_data->>'name',split_part(new.email,'@',1)),new.email,'driver'::public.user_role)
 on conflict(id) do update set name=excluded.name,login_email=excluded.login_email,updated_at=now();
 return new;end $fn$ $sql$;
end if;end $migration$;
