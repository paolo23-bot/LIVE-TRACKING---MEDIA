alter table public.profiles
  add column if not exists role text not null default 'user';

alter table public.profiles
  alter column role set default 'user';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('user', 'driver', 'admin'));
  end if;
end;
$$;

revoke update on table public.profiles from authenticated;
grant update (
  full_name,
  first_name,
  middle_name,
  last_name,
  suffix,
  phone_number,
  avatar_path
) on table public.profiles to authenticated;
