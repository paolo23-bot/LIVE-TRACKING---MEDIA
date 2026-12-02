drop function if exists public.admin_update_ticket_passenger_names(uuid, text[]);

create or replace function public.admin_update_scheduled_ticket_details(
  p_ticket_id uuid,
  p_scheduled_date date,
  p_passenger_count integer,
  p_passenger_names text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ticket_record public.tickets%rowtype;
  schedule_record public.trip_schedules%rowtype;
  normalized_passenger_names text[];
  scheduled_departure_time time without time zone;
  updated_departure_at timestamptz;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an Admin can edit scheduled trip details.';
  end if;
  if p_ticket_id is null
     or p_scheduled_date is null
     or p_passenger_count is null
     or p_passenger_count < 1
     or p_passenger_count > 100
     or p_passenger_names is null
     or array_ndims(p_passenger_names) is distinct from 1
     or cardinality(p_passenger_names) <> p_passenger_count
     or exists (
       select 1
       from unnest(p_passenger_names) as passenger(name)
       where nullif(trim(passenger.name), '') is null
          or length(trim(passenger.name)) > 100
     ) then
    raise exception 'Enter one name of 100 characters or fewer for every passenger.';
  end if;

  select * into ticket_record
  from public.tickets
  where id = p_ticket_id
  for update;
  if not found or ticket_record.status <> 'approved' then
    raise exception 'Only approved scheduled tickets can be edited.';
  end if;

  select * into schedule_record
  from public.trip_schedules
  where ticket_id = p_ticket_id
  for update;
  if not found or schedule_record.status <> 'scheduled' then
    raise exception 'Trip details can only be changed before the trip starts.';
  end if;

  scheduled_departure_time := (
    schedule_record.departure_at at time zone 'Asia/Manila'
  )::time;
  updated_departure_at := (
    p_scheduled_date + scheduled_departure_time
  ) at time zone 'Asia/Manila';

  if p_scheduled_date < (now() at time zone 'Asia/Manila')::date
     or updated_departure_at <= now() then
    raise exception 'Choose a travel date and departure time in the future.';
  end if;

  select array_agg(trim(passenger.name) order by passenger.position)
  into normalized_passenger_names
  from unnest(p_passenger_names) with ordinality as passenger(name, position);

  update public.tickets
  set travel_date = p_scheduled_date,
      passenger_count = p_passenger_count,
      passenger_names = normalized_passenger_names
  where id = p_ticket_id;

  update public.trip_schedules
  set scheduled_date = p_scheduled_date,
      departure_at = updated_departure_at,
      passenger_count = p_passenger_count,
      passenger_names = normalized_passenger_names,
      updated_at = now()
  where id = schedule_record.id;

  insert into public.notifications (user_id, title, message)
  values
    (
      schedule_record.requester_id,
      'Trip details updated',
      format(
        'Your trip from %s to %s has been updated for %s.',
        schedule_record.origin,
        schedule_record.destination,
        p_scheduled_date
      )
    ),
    (
      schedule_record.driver_id,
      'Trip details updated',
      format(
        'Your assigned trip from %s to %s has been updated for %s.',
        schedule_record.origin,
        schedule_record.destination,
        p_scheduled_date
      )
    );
exception
  when unique_violation then
    raise exception 'That Driver or vehicle already has an assignment on the selected date.';
end;
$$;

revoke all on function public.admin_update_scheduled_ticket_details(uuid, date, integer, text[]) from public, anon;
grant execute on function public.admin_update_scheduled_ticket_details(uuid, date, integer, text[]) to authenticated;

notify pgrst, 'reload schema';
