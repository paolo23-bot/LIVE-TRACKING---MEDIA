create or replace function public.admin_update_ticket_passenger_names(
  p_ticket_id uuid,
  p_passenger_names text[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ticket_record public.tickets%rowtype;
  normalized_passenger_names text[];
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can edit passenger names.';
  end if;
  if p_ticket_id is null
     or p_passenger_names is null
     or array_ndims(p_passenger_names) is distinct from 1
     or cardinality(p_passenger_names) < 1
     or cardinality(p_passenger_names) > 100
     or exists (
       select 1
       from unnest(p_passenger_names) as passenger(name)
       where nullif(trim(passenger.name), '') is null
          or length(trim(passenger.name)) > 100
     ) then
    raise exception 'Enter a name of 100 characters or fewer for every passenger.';
  end if;

  select * into ticket_record
  from public.tickets
  where id = p_ticket_id
  for update;
  if not found then
    raise exception 'The ticket could not be found.';
  end if;
  if ticket_record.passenger_count is null
     or cardinality(p_passenger_names) <> ticket_record.passenger_count then
    raise exception 'Enter exactly one name for every passenger.';
  end if;

  select array_agg(trim(passenger.name) order by passenger.position)
  into normalized_passenger_names
  from unnest(p_passenger_names) with ordinality as passenger(name, position);

  update public.tickets
  set passenger_names = normalized_passenger_names
  where id = p_ticket_id;

  update public.trip_schedules
  set passenger_names = normalized_passenger_names
  where ticket_id = p_ticket_id;
end;
$$;

revoke all on function public.admin_update_ticket_passenger_names(uuid, text[]) from public, anon;
grant execute on function public.admin_update_ticket_passenger_names(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';
