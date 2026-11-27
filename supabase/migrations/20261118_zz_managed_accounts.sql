create table if not exists public.managed_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9._-]{3,32}$'),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'driver', 'admin')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists managed_accounts_created_at_idx
  on public.managed_accounts (created_at desc);

alter table public.managed_accounts enable row level security;

revoke all on table public.managed_accounts from anon, authenticated, public;
grant all on table public.managed_accounts to service_role;
