create or replace function public.user_get_admin_emergency_contact_number()
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  emergency_number text;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'user'
  ) then
    raise exception 'Only signed-in Users can view the Admin emergency contact.';
  end if;

  select nullif(trim(admin_profile.phone_number), '')
  into emergency_number
  from public.profiles admin_profile
  where admin_profile.role = 'admin'
    and nullif(trim(admin_profile.phone_number), '') is not null
  order by admin_profile.id
  limit 1;

  return emergency_number;
end;
$$;

revoke all on function public.user_get_admin_emergency_contact_number() from public, anon;
grant execute on function public.user_get_admin_emergency_contact_number() to authenticated;

notify pgrst, 'reload schema';
