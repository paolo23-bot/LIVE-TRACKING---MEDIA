create table if not exists public.personal_leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null check (length(btrim(reason)) between 1 and 2000),
  attachment_path text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending' and reviewed_at is not null)
  ),
  check (attachment_path like user_id::text || '/%')
);

create index if not exists personal_leave_requests_status_created_at_idx
  on public.personal_leave_requests (status, created_at desc);
create index if not exists personal_leave_requests_user_created_at_idx
  on public.personal_leave_requests (user_id, created_at desc);

alter table public.personal_leave_requests enable row level security;

revoke all on table public.personal_leave_requests from public, anon, authenticated;
grant select on public.personal_leave_requests to authenticated;
grant insert (user_id, start_date, end_date, reason, attachment_path)
  on public.personal_leave_requests to authenticated;
grant update (status, reviewed_by, reviewed_at)
  on public.personal_leave_requests to authenticated;

drop policy if exists personal_leave_requests_select_own_or_admin
  on public.personal_leave_requests;
create policy personal_leave_requests_select_own_or_admin
  on public.personal_leave_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists personal_leave_requests_driver_insert
  on public.personal_leave_requests;
create policy personal_leave_requests_driver_insert
  on public.personal_leave_requests for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'driver'
    )
  );

drop policy if exists personal_leave_requests_admin_review
  on public.personal_leave_requests;
create policy personal_leave_requests_admin_review
  on public.personal_leave_requests for update to authenticated
  using (public.is_admin() and status = 'pending')
  with check (
    public.is_admin()
    and status in ('approved', 'rejected')
    and reviewed_by = auth.uid()
    and reviewed_at is not null
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'personal-leave-evidence',
  'personal-leave-evidence',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists personal_leave_evidence_driver_upload on storage.objects;
create policy personal_leave_evidence_driver_upload
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'personal-leave-evidence'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'driver'
    )
  );

drop policy if exists personal_leave_evidence_select_own_or_admin on storage.objects;
create policy personal_leave_evidence_select_own_or_admin
  on storage.objects for select to authenticated
  using (
    bucket_id = 'personal-leave-evidence'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists personal_leave_evidence_delete_unlinked_own on storage.objects;
create policy personal_leave_evidence_delete_unlinked_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'personal-leave-evidence'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (
      select 1
      from public.personal_leave_requests
      where attachment_path = storage.objects.name
    )
  );

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'personal_leave_requests'
  ) then
    alter publication supabase_realtime add table public.personal_leave_requests;
  end if;
end;
$$;
