alter table public.vehicles
  add column if not exists maintenance_reason text,
  add column if not exists maintenance_note text,
  add column if not exists maintenance_reported_at timestamptz,
  add column if not exists maintenance_reported_by uuid references public.profiles(id);

create or replace function public.driver_report_vehicle_maintenance(
  p_vehicle_id uuid,
  p_trip_schedule_id uuid,
  p_reason text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  trip_record public.trip_schedules%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Only signed-in Drivers can report vehicle maintenance.';
  end if;

  select * into trip_record
  from public.trip_schedules
  where id = p_trip_schedule_id
    and driver_id = auth.uid()
    and vehicle_id = p_vehicle_id
  for update;

  if not found then
    raise exception 'This vehicle is not assigned to your active trip.';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'Select a maintenance reason.';
  end if;

  update public.vehicles
  set status = 'under_maintenance',
      maintenance_reason = trim(p_reason),
      maintenance_note = nullif(trim(coalesce(p_note, '')), ''),
      maintenance_reported_at = now(),
      maintenance_reported_by = auth.uid(),
      updated_at = now()
  where id = p_vehicle_id;

  insert into public.notifications (user_id, title, message)
  select
    profile.id,
    'Vehicle under maintenance',
    format('%s reported %s: %s.',
      coalesce(nullif(trim((select full_name from public.profiles where id = auth.uid())), ''), 'Driver'),
      trip_record.vehicle_plate_number,
      trim(p_reason)
    )
  from public.profiles profile
  where profile.role = 'admin';
end $$;

revoke all on function public.driver_report_vehicle_maintenance(uuid, uuid, text, text) from public, anon;
grant execute on function public.driver_report_vehicle_maintenance(uuid, uuid, text, text) to authenticated;

create or replace function public.driver_resolve_vehicle_maintenance(
  p_vehicle_id uuid,
  p_trip_schedule_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  trip_record public.trip_schedules%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Only signed-in Drivers can resolve vehicle maintenance.';
  end if;

  select * into trip_record
  from public.trip_schedules
  where id = p_trip_schedule_id
    and driver_id = auth.uid()
    and vehicle_id = p_vehicle_id
  for update;

  if not found then
    raise exception 'This vehicle is not assigned to your active trip.';
  end if;

  update public.vehicles
  set status = 'available',
      maintenance_reason = null,
      maintenance_note = null,
      maintenance_reported_at = null,
      maintenance_reported_by = null,
      updated_at = now()
  where id = p_vehicle_id;

  insert into public.notifications (user_id, title, message)
  select
    profile.id,
    'Vehicle maintenance fixed',
    format('%s maintenance issue on %s has been resolved.',
      trip_record.vehicle_plate_number,
      trip_record.vehicle_plate_number
    )
  from public.profiles profile
  where profile.role = 'admin';
end $$;

revoke all on function public.driver_resolve_vehicle_maintenance(uuid, uuid) from public, anon;
grant execute on function public.driver_resolve_vehicle_maintenance(uuid, uuid) to authenticated;
