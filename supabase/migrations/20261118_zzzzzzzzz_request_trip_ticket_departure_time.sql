alter table public.tickets
  add column if not exists requested_departure_time time without time zone;

drop function if exists public.request_trip_ticket(text, text, date, integer);
drop function if exists public.request_trip_ticket(text, text, date, integer, text);

create or replace function public.request_trip_ticket(
  p_origin text,
  p_destination text,
  p_travel_date date,
  p_departure_time time without time zone,
  p_passenger_count integer,
  p_purpose text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_ticket_id uuid;
  requester_role_value text;
begin
  if auth.uid() is null then
    raise exception 'Sign in before requesting a ticket.';
  end if;

  select role into requester_role_value
  from public.profiles
  where id = auth.uid();

  if requester_role_value is null or requester_role_value <> 'user' then
    raise exception 'Only User accounts can request trip tickets.';
  end if;
  if nullif(trim(p_origin), '') is null or length(trim(p_origin)) > 160
     or nullif(trim(p_destination), '') is null or length(trim(p_destination)) > 160 then
    raise exception 'Pickup and destination are required and must be 160 characters or fewer.';
  end if;
  if p_travel_date is null or p_travel_date < current_date then
    raise exception 'Travel date cannot be in the past.';
  end if;
  if p_departure_time is null then
    raise exception 'Requested departure time is required.';
  end if;
  if p_passenger_count is null or p_passenger_count < 1 or p_passenger_count > 100 then
    raise exception 'Passenger count must be between 1 and 100.';
  end if;
  if p_purpose is not null and length(trim(p_purpose)) > 500 then
    raise exception 'Trip purpose must be 500 characters or fewer.';
  end if;

  insert into public.tickets (
    ticket_code,
    user_id,
    origin,
    destination,
    travel_date,
    requested_departure_time,
    passenger_count,
    purpose,
    requester_role,
    status
  )
  values (
    format('TKT-%s', upper(replace(gen_random_uuid()::text, '-', ''))),
    auth.uid(),
    trim(p_origin),
    trim(p_destination),
    p_travel_date,
    p_departure_time,
    p_passenger_count,
    nullif(trim(p_purpose), ''),
    requester_role_value,
    'pending'
  )
  returning id into new_ticket_id;

  insert into public.notifications (user_id, title, message)
  values (
    auth.uid(),
    'Ticket request received',
    format(
      'Your request from %s to %s on %s at %s is pending approval.',
      trim(p_origin),
      trim(p_destination),
      p_travel_date,
      p_departure_time
    )
  );

  return new_ticket_id;
end;
$$;

revoke all on function public.request_trip_ticket(text, text, date, time without time zone, integer, text)
  from public, anon;
grant execute on function public.request_trip_ticket(text, text, date, time without time zone, integer, text)
  to authenticated;

notify pgrst, 'reload schema';
