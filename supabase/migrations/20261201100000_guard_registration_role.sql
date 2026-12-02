alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('user', 'driver', 'admin', 'guard'));

alter table public.managed_accounts
  drop constraint if exists managed_accounts_role_check;

alter table public.managed_accounts
  add constraint managed_accounts_role_check
  check (role in ('user', 'driver', 'admin', 'guard'));

do $$
declare
  existing_constraint record;
begin
  for existing_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.account_registration_requests'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) like '%requested_role%'
        or pg_get_constraintdef(oid) like '%department%'
      )
  loop
    execute format(
      'alter table public.account_registration_requests drop constraint %I',
      existing_constraint.conname
    );
  end loop;
end;
$$;

alter table public.account_registration_requests
  add constraint account_registration_requests_requested_role_check
  check (requested_role in ('user', 'driver', 'guard')),
  add constraint account_registration_requests_department_role_check
  check (
    (department is null or length(btrim(department)) between 1 and 50)
    and (requested_role = 'user' or department is null)
  ),
  add constraint account_registration_requests_approved_details_check
  check (
    status not in ('approved', 'account_created')
    or (
      employee_id is not null
      and full_name is not null
      and phone_number is not null
      and (
        (requested_role = 'user' and department is not null)
        or (requested_role in ('driver', 'guard') and department is null)
      )
    )
  );
