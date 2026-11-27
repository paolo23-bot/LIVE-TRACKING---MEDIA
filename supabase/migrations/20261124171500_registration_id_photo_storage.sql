alter table public.account_registration_requests
  alter column employee_id drop not null,
  add column if not exists id_image_path text;

drop policy if exists account_registration_requests_public_submit
  on public.account_registration_requests;

revoke insert on table public.account_registration_requests from anon, authenticated;
revoke insert (employee_id, full_name, requested_role, phone_number, department)
  on table public.account_registration_requests from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ptv-id-registration-photos',
  'ptv-id-registration-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
