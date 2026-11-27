alter table public.profiles
  add column if not exists employee_id text;

create unique index if not exists profiles_employee_id_unique_idx
  on public.profiles (lower(btrim(employee_id)))
  where employee_id is not null and btrim(employee_id) <> '';

create table if not exists public.account_registration_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id text
    check (employee_id ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{1,63}$'),
  full_name text
    check (full_name is null or length(btrim(full_name)) between 1 and 150),
  requested_role text not null
    check (requested_role in ('user', 'driver')),
  phone_number text
    check (phone_number is null or (
      length(phone_number) <= 32
      and length(regexp_replace(phone_number, '[^0-9]', '', 'g')) between 7 and 15
    )),
  department text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'account_created')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_account_id uuid references public.managed_accounts(id) on delete set null,
  check (
    (department is null or length(btrim(department)) between 1 and 50)
    and (requested_role = 'user' or department is null)
  ),
  check (
    status not in ('approved', 'account_created')
    or (
      employee_id is not null
      and full_name is not null
      and phone_number is not null
      and (
        (requested_role = 'user' and department is not null)
        or (requested_role = 'driver' and department is null)
      )
    )
  )
);

create unique index if not exists account_registration_requests_active_employee_id_idx
  on public.account_registration_requests (lower(btrim(employee_id)))
  where status in ('pending', 'approved', 'account_created');

create index if not exists account_registration_requests_status_submitted_at_idx
  on public.account_registration_requests (status, submitted_at desc);

alter table public.account_registration_requests enable row level security;

revoke all on table public.account_registration_requests from anon, authenticated, public;
grant insert (employee_id, full_name, requested_role, phone_number, department)
  on table public.account_registration_requests to anon, authenticated;
grant all on table public.account_registration_requests to service_role;

create policy account_registration_requests_public_submit
  on public.account_registration_requests
  for insert to anon, authenticated
  with check (
    status = 'pending'
    and reviewed_at is null
    and reviewed_by is null
    and created_account_id is null
  );
