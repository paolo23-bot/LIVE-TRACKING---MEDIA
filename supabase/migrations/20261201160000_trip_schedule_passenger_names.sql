alter table public.trip_schedules
  add column if not exists passenger_names text[] not null default '{}'::text[];

update public.trip_schedules schedule
set passenger_names = coalesce(ticket.passenger_names, '{}'::text[])
from public.tickets ticket
where ticket.id = schedule.ticket_id;

create or replace function public.admin_approve_ticket(
  p_ticket_id uuid,
  p_driver_id uuid,
  p_vehicle_id uuid,
  p_scheduled_date date,
  p_departure_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ticket_record public.tickets%rowtype;
  driver_record public.profiles%rowtype;
  vehicle_record public.vehicles%rowtype;
  new_schedule_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can approve and assign trip tickets.';
  end if;
  if p_scheduled_date is null or p_departure_at is null or p_departure_at < now() then
    raise exception 'Choose a departure time in the future.';
  end if;

  select * into ticket_record
  from public.tickets
  where id = p_ticket_id
  for update;
  if not found or ticket_record.status <> 'pending' then
    raise exception 'This ticket is no longer pending review.';
  end if;

  select * into driver_record
  from public.profiles
  where id = p_driver_id and role = 'driver';
  if not found then
    raise exception 'Choose an active Driver account.';
  end if;

  select * into vehicle_record
  from public.vehicles
  where id = p_vehicle_id and status in ('available', 'scheduled')
  for update;
  if not found then
    raise exception 'Choose an available vehicle.';
  end if;

  insert into public.trip_schedules (
    ticket_id,
    requester_id,
    requester_role,
    driver_id,
    vehicle_id,
    scheduled_date,
    departure_at,
    origin,
    destination,
    purpose,
    passenger_count,
    passenger_names,
    driver_name,
    vehicle_plate_number,
    vehicle_model,
    approved_by
  )
  values (
    ticket_record.id,
    ticket_record.user_id,
    ticket_record.requester_role,
    p_driver_id,
    p_vehicle_id,
    p_scheduled_date,
    p_departure_at,
    ticket_record.origin,
    ticket_record.destination,
    ticket_record.purpose,
    ticket_record.passenger_count,
    coalesce(ticket_record.passenger_names, '{}'::text[]),
    coalesce(nullif(driver_record.full_name, ''), 'Driver'),
    vehicle_record.plate_number,
    vehicle_record.model,
    auth.uid()
  )
  returning id into new_schedule_id;

  update public.tickets
  set status = 'approved',
      travel_date = p_scheduled_date,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = ticket_record.id;

  update public.vehicles
  set status = 'scheduled',
      updated_at = now()
  where id = vehicle_record.id;

  insert into public.trip_status_logs (trip_schedule_id, status, updated_by)
  values (new_schedule_id, 'scheduled', auth.uid());

  insert into public.notifications (user_id, title, message)
  values (
    p_driver_id,
    'New trip assignment',
    format('You are assigned to drive from %s to %s on %s.',
      ticket_record.origin,
      ticket_record.destination,
      p_scheduled_date
    )
  );

  return new_schedule_id;
exception
  when unique_violation then
    raise exception 'That Driver or vehicle already has an outstanding assignment on this date.';
end;
$$;

notify pgrst, 'reload schema';
