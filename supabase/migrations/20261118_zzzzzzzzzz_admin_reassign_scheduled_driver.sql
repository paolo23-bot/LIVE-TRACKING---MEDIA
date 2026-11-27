create or replace function public.admin_reassign_scheduled_driver(
  p_trip_schedule_id uuid,
  p_driver_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  schedule_record public.trip_schedules%rowtype;
  driver_record public.profiles%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an Admin can change a trip assignment.';
  end if;
  if p_driver_id is null then
    raise exception 'Select a Driver account.';
  end if;

  select * into schedule_record
  from public.trip_schedules
  where id = p_trip_schedule_id
  for update;
  if not found or schedule_record.status <> 'scheduled' then
    raise exception 'The Driver can only be changed before the trip starts.';
  end if;

  select * into driver_record
  from public.profiles
  where id = p_driver_id
    and role = 'driver';
  if not found then
    raise exception 'Select a valid Driver account.';
  end if;
  if p_driver_id = schedule_record.driver_id then
    return;
  end if;

  update public.trip_schedules
  set driver_id = driver_record.id,
      driver_name = coalesce(nullif(trim(driver_record.full_name), ''), 'Driver'),
      updated_at = now()
  where id = schedule_record.id;

  insert into public.notifications (user_id, title, message)
  values
    (
      schedule_record.driver_id,
      'Trip assignment changed',
      format(
        'The trip from %s to %s on %s has been reassigned to %s.',
        schedule_record.origin,
        schedule_record.destination,
        schedule_record.scheduled_date,
        coalesce(nullif(trim(driver_record.full_name), ''), 'another Driver')
      )
    ),
    (
      driver_record.id,
      'New trip assignment',
      format(
        'You are assigned to drive from %s to %s on %s.',
        schedule_record.origin,
        schedule_record.destination,
        schedule_record.scheduled_date
      )
    ),
    (
      schedule_record.requester_id,
      'Driver assignment changed',
      format(
        'Your trip from %s to %s on %s has been assigned to %s.',
        schedule_record.origin,
        schedule_record.destination,
        schedule_record.scheduled_date,
        coalesce(nullif(trim(driver_record.full_name), ''), 'a Driver')
      )
    );
exception
  when unique_violation then
    raise exception 'That Driver already has an outstanding assignment on the selected date.';
end;
$$;

revoke all on function public.admin_reassign_scheduled_driver(uuid, uuid) from public, anon;
grant execute on function public.admin_reassign_scheduled_driver(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
