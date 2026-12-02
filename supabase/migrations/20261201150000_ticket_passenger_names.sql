alter table public.tickets
  add column if not exists passenger_names text[] not null default '{}'::text[];

drop function if exists public.request_trip_ticket(
  text, text, date, time without time zone, integer, text
);

create or replace function public.request_trip_ticket(
  p_origin text,
  p_destination text,
  p_travel_date date,
  p_departure_time time without time zone,
  p_passenger_count integer,
  p_purpose text,
  p_passenger_names text[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_ticket_id uuid;
  requester_role_value text;
  normalized_passenger_names text[];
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
  if p_passenger_names is null
     or array_ndims(p_passenger_names) is distinct from 1
     or cardinality(p_passenger_names) <> p_passenger_count
     or exists (
       select 1
       from unnest(p_passenger_names) as passenger(name)
       where nullif(trim(passenger.name), '') is null
          or length(trim(passenger.name)) > 100
     ) then
    raise exception 'Enter a name of 100 characters or fewer for every passenger.';
  end if;
  if p_purpose is not null and length(trim(p_purpose)) > 500 then
    raise exception 'Trip purpose must be 500 characters or fewer.';
  end if;

  select array_agg(trim(passenger.name) order by passenger.position)
  into normalized_passenger_names
  from unnest(p_passenger_names) with ordinality as passenger(name, position);

  insert into public.tickets (
    ticket_code,
    user_id,
    origin,
    destination,
    travel_date,
    requested_departure_time,
    passenger_count,
    passenger_names,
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
    normalized_passenger_names,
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

drop function if exists public.user_update_pending_ticket(
  uuid, text, text, date, time without time zone, integer, text
);

create or replace function public.user_update_pending_ticket(
  p_ticket_id uuid,
  p_origin text,
  p_destination text,
  p_travel_date date,
  p_departure_time time without time zone,
  p_passenger_count integer,
  p_purpose text,
  p_passenger_names text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_role_value text;
  ticket_record public.tickets%rowtype;
  normalized_passenger_names text[];
  was_rejected boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in before editing a ticket.';
  end if;

  select role into requester_role_value
  from public.profiles
  where id = auth.uid();

  if requester_role_value is distinct from 'user' then
    raise exception 'Only User accounts can edit trip tickets.';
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
  if p_passenger_names is null
     or array_ndims(p_passenger_names) is distinct from 1
     or cardinality(p_passenger_names) <> p_passenger_count
     or exists (
       select 1
       from unnest(p_passenger_names) as passenger(name)
       where nullif(trim(passenger.name), '') is null
          or length(trim(passenger.name)) > 100
     ) then
    raise exception 'Enter a name of 100 characters or fewer for every passenger.';
  end if;
  if p_purpose is not null and length(trim(p_purpose)) > 500 then
    raise exception 'Trip purpose must be 500 characters or fewer.';
  end if;

  select array_agg(trim(passenger.name) order by passenger.position)
  into normalized_passenger_names
  from unnest(p_passenger_names) with ordinality as passenger(name, position);

  select * into ticket_record
  from public.tickets
  where id = p_ticket_id
    and user_id = auth.uid()
    and requester_role = 'user'
  for update;

  if not found or coalesce(ticket_record.status, '') not in ('pending', 'rejected') then
    raise exception 'Only your pending or rejected trip requests can be edited.';
  end if;

  was_rejected := ticket_record.status = 'rejected';

  update public.tickets
  set origin = trim(p_origin),
      destination = trim(p_destination),
      travel_date = p_travel_date,
      requested_departure_time = p_departure_time,
      passenger_count = p_passenger_count,
      passenger_names = normalized_passenger_names,
      purpose = nullif(trim(p_purpose), ''),
      status = case when was_rejected then 'pending' else status end,
      rejection_reason = case when was_rejected then null else rejection_reason end,
      reviewed_by = case when was_rejected then null else reviewed_by end,
      reviewed_at = case when was_rejected then null else reviewed_at end
  where id = p_ticket_id;

  if was_rejected then
    insert into public.notifications (user_id, title, message)
    values (
      auth.uid(),
      'Trip request resubmitted',
      format(
        'Your request from %s to %s on %s at %s was resubmitted and is pending approval.',
        trim(p_origin),
        trim(p_destination),
        p_travel_date,
        p_departure_time
      )
    );
  end if;
end;
$$;

revoke all on function public.request_trip_ticket(
  text, text, date, time without time zone, integer, text, text[]
) from public, anon;
grant execute on function public.request_trip_ticket(
  text, text, date, time without time zone, integer, text, text[]
) to authenticated;

revoke all on function public.user_update_pending_ticket(
  uuid, text, text, date, time without time zone, integer, text, text[]
) from public, anon;
grant execute on function public.user_update_pending_ticket(
  uuid, text, text, date, time without time zone, integer, text, text[]
) to authenticated;

notify pgrst, 'reload schema';
