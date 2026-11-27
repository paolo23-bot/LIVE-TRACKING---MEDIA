alter table public.profiles
  add column if not exists department text;

create or replace function public.driver_get_assigned_requester_profiles()
returns table (
  id uuid,
  full_name text,
  department text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct requester.id, requester.full_name, requester.department
  from public.trip_schedules schedule
  join public.profiles driver
    on driver.id = auth.uid()
   and driver.role = 'driver'
  join public.profiles requester
    on requester.id = schedule.requester_id
  where schedule.driver_id = auth.uid();
$$;

revoke all on function public.driver_get_assigned_requester_profiles() from public, anon;
grant execute on function public.driver_get_assigned_requester_profiles() to authenticated;

notify pgrst, 'reload schema';
