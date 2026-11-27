alter table public.profiles
  add column if not exists named_phone_numbers jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_named_phone_numbers_object_array'
  ) then
    alter table public.profiles
      add constraint profiles_named_phone_numbers_object_array
      check (jsonb_typeof(named_phone_numbers) = 'array');
  end if;
end $$;

create or replace function public.user_get_admin_emergency_contacts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  admin_profile public.profiles%rowtype;
  contacts jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'Only signed-in Users can view Admin emergency contacts.';
  end if;

  select * into admin_profile
  from public.profiles
  where role = 'admin'
  order by
    (coalesce(phone_number, '') = '') asc,
    (coalesce(named_phone_numbers, '[]'::jsonb) = '[]'::jsonb) asc,
    created_at asc
  limit 1;

  if not found then
    return '[]'::jsonb;
  end if;

  contacts := coalesce(admin_profile.named_phone_numbers, '[]'::jsonb);
  if nullif(trim(admin_profile.phone_number), '') is not null then
    contacts := jsonb_build_array(jsonb_build_object(
      'id', 'primary',
      'name', 'Admin',
      'phoneNumber', trim(admin_profile.phone_number)
    )) || contacts;
  end if;
  return contacts;
end $$;

create or replace function public.driver_get_admin_emergency_contacts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  admin_profile public.profiles%rowtype;
  contacts jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'Only signed-in Drivers can view Admin emergency contacts.';
  end if;

  select * into admin_profile
  from public.profiles
  where role = 'admin'
  order by
    (coalesce(phone_number, '') = '') asc,
    (coalesce(named_phone_numbers, '[]'::jsonb) = '[]'::jsonb) asc,
    created_at asc
  limit 1;

  if not found then
    return '[]'::jsonb;
  end if;

  contacts := coalesce(admin_profile.named_phone_numbers, '[]'::jsonb);
  if nullif(trim(admin_profile.phone_number), '') is not null then
    contacts := jsonb_build_array(jsonb_build_object(
      'id', 'primary',
      'name', 'Admin',
      'phoneNumber', trim(admin_profile.phone_number)
    )) || contacts;
  end if;
  return contacts;
end $$;

revoke all on function public.user_get_admin_emergency_contacts() from public, anon;
grant execute on function public.user_get_admin_emergency_contacts() to authenticated;
revoke all on function public.driver_get_admin_emergency_contacts() from public, anon;
grant execute on function public.driver_get_admin_emergency_contacts() to authenticated;

create or replace function public.admin_save_named_phone_numbers(p_phone_numbers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where id = auth.uid() and role = 'admin'
  ) then
    raise exception 'Only an Admin can update named phone numbers.';
  end if;

  if p_phone_numbers is null or jsonb_typeof(p_phone_numbers) <> 'array' then
    raise exception 'Named phone numbers must be a JSON array.';
  end if;

  update public.profiles
  set named_phone_numbers = p_phone_numbers,
      updated_at = now()
  where id = auth.uid();

  insert into public.notifications (user_id, title, message)
  select
    profile.id,
    'Emergency contacts updated',
    'The Admin emergency contacts have been updated.'
  from public.profiles profile
  where profile.role in ('user', 'driver');

  return p_phone_numbers;
end $$;

revoke all on function public.admin_save_named_phone_numbers(jsonb) from public, anon;
grant execute on function public.admin_save_named_phone_numbers(jsonb) to authenticated;
