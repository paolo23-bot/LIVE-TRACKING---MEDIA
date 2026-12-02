create or replace function public.guard_confirm_trip_return(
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
    raise exception 'Only a Guard can confirm a trip return.';
  end if;

  select * into schedule_record
  from public.trip_schedules
  where id = p_trip_schedule_id
  for update;
  if not found
     or schedule_record.status <> 'returning'
     or schedule_record.guard_departed_at is null
     or schedule_record.returned_at is not null then
    raise exception 'The Driver must start the return trip before Guard can approve time in.';
  end if;

  update public.trip_schedules
  set status = 'completed',
      returned_at = now(),
      guard_returned_by = auth.uid(),
      updated_at = now()
  where id = p_trip_schedule_id
  returning returned_at into confirmed_at;

  update public.tickets
  set status = 'completed'
  where id = schedule_record.ticket_id;

  update public.vehicles
  set status = case when exists (
        select 1
        from public.trip_schedules other_schedule
        where other_schedule.vehicle_id = schedule_record.vehicle_id
          and other_schedule.id <> p_trip_schedule_id
          and other_schedule.status not in ('completed', 'cancelled')
      ) then 'scheduled' else 'available' end,
      updated_at = now()
  where id = schedule_record.vehicle_id;

  insert into public.trip_status_logs (trip_schedule_id, status, updated_by)
  values (p_trip_schedule_id, 'completed', auth.uid());

  insert into public.notifications (user_id, title, message)
  values
    (
      schedule_record.driver_id,
      'Guard confirmed return',
      format('A Guard confirmed your return from %s to %s.', schedule_record.destination, schedule_record.origin)
    ),
    (
      schedule_record.requester_id,
      'Trip completed',
      format('Your trip from %s to %s has returned to the checkpoint.', schedule_record.origin, schedule_record.destination)
    );

  return confirmed_at;
end;
$$;

revoke all on function public.guard_confirm_trip_return(uuid) from public, anon, authenticated;
grant execute on function public.guard_confirm_trip_return(uuid) to authenticated;
