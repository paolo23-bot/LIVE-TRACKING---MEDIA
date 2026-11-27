alter table public.tickets
  add column if not exists requested_departure_time time without time zone;

create or replace function public.user_update_pending_ticket(
  p_ticket_id uuid,
  p_origin text,
  p_destination text,
  p_travel_date date,
  p_departure_time time without time zone,
  p_passenger_count integer,
  p_purpose text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_role_value text;
  updated_rows integer;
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
  if p_purpose is not null and length(trim(p_purpose)) > 500 then
    raise exception 'Trip purpose must be 500 characters or fewer.';
  end if;

  update public.tickets
  set origin = trim(p_origin),
      destination = trim(p_destination),
      travel_date = p_travel_date,
      requested_departure_time = p_departure_time,
      passenger_count = p_passenger_count,
      purpose = nullif(trim(p_purpose), '')
  where id = p_ticket_id
    and user_id = auth.uid()
    and requester_role = 'user'
    and status = 'pending';

  get diagnostics updated_rows = row_count;
  if updated_rows = 0 then
    raise exception 'Only your pending trip requests can be edited.';
  end if;
end;
$$;

revoke all on function public.user_update_pending_ticket(
  uuid, text, text, date, time without time zone, integer, text
) from public, anon;
grant execute on function public.user_update_pending_ticket(
  uuid, text, text, date, time without time zone, integer, text
) to authenticated;
