create or replace function public.guard_confirm_trip_departure(
  p_trip_schedule_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  schedule_record public.trip_schedules%rowtype;
  confirmed_at timestamptz;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'guard'
  ) then
    raise exception 'Only a Guard can start a trip.';
  end if;

  select * into schedule_record
  from public.trip_schedules
  where id = p_trip_schedule_id
  for update;
  if not found or schedule_record.status <> 'scheduled' then
    raise exception 'This trip is no longer waiting for a Guard to start it.';
  end if;

  update public.trip_schedules
  set status = 'outbound',
      guard_departed_at = coalesce(guard_departed_at, now()),
      guard_departed_by = coalesce(guard_departed_by, auth.uid()),
      updated_at = now()
  where id = p_trip_schedule_id
  returning guard_departed_at into confirmed_at;

  update public.vehicles
  set status = 'on_trip',
      updated_at = now()
  where id = schedule_record.vehicle_id;

  insert into public.trip_status_logs (trip_schedule_id, status, updated_by)
  values (p_trip_schedule_id, 'outbound', auth.uid());

  insert into public.notifications (user_id, title, message)
  values
    (
      schedule_record.driver_id,
      'Guard started the trip',
      format('A Guard started your trip from %s to %s.', schedule_record.origin, schedule_record.destination)
    ),
    (
      schedule_record.requester_id,
      'Trip started',
      format('Your trip from %s to %s has left the checkpoint.', schedule_record.origin, schedule_record.destination)
    );

  return confirmed_at;
end;
$$;

create or replace function public.driver_update_trip_status(
  p_trip_schedule_id uuid,
  p_new_status text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  schedule_record public.trip_schedules%rowtype;
  allowed_transition boolean := false;
begin
  select * into schedule_record
  from public.trip_schedules
  where id = p_trip_schedule_id
    and driver_id = auth.uid()
  for update;
  if not found then
    raise exception 'This trip is not assigned to the signed-in Driver.';
  end if;

  if schedule_record.status = 'scheduled' and p_new_status = 'outbound' then
    raise exception 'Only a Guard can start this trip.';
  end if;
  if schedule_record.status = 'returning' and p_new_status = 'completed' then
    raise exception 'A Guard must confirm and log the vehicle return before the trip can be completed.';
  end if;

  allowed_transition :=
    (schedule_record.status = 'outbound' and p_new_status = 'at_destination')
    or (schedule_record.status = 'at_destination' and p_new_status = 'returning');
  if not allowed_transition then
    raise exception 'That trip status transition is not allowed.';
  end if;

  update public.trip_schedules
  set status = p_new_status,
      arrival_at = case when p_new_status = 'at_destination' then now() else arrival_at end,
      updated_at = now()
  where id = p_trip_schedule_id;

  insert into public.trip_status_logs (trip_schedule_id, status, updated_by)
  values (p_trip_schedule_id, p_new_status, auth.uid());

  insert into public.notifications (user_id, title, message)
  values (
    schedule_record.requester_id,
    case p_new_status
      when 'at_destination' then 'Driver arrived'
      else 'Return trip started'
    end,
    case p_new_status
      when 'at_destination' then format('The Driver has arrived at %s.', schedule_record.destination)
      else 'The Driver has started the return journey.'
    end
  );
end;
$$;

revoke all on function public.guard_confirm_trip_departure(uuid) from public, anon, authenticated;
grant execute on function public.guard_confirm_trip_departure(uuid) to authenticated;

revoke all on function public.driver_update_trip_status(uuid, text) from public, anon;
grant execute on function public.driver_update_trip_status(uuid, text) to authenticated;
