create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

alter table public.tickets
  add column if not exists purpose text,
  add column if not exists requester_role text not null default 'user',
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists rejection_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tickets_requester_role_check'
      and conrelid = 'public.tickets'::regclass
  ) then
    alter table public.tickets
      add constraint tickets_requester_role_check
      check (requester_role = 'user');
  end if;
end;
$$;

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  plate_number text not null unique
    check (length(trim(plate_number)) between 2 and 20),
  model text not null check (length(trim(model)) between 1 and 100),
  vehicle_type text not null default 'Vehicle'
    check (length(trim(vehicle_type)) between 1 and 50),
  capacity integer not null check (capacity between 1 and 100),
  status text not null default 'available'
    check (status in ('available', 'scheduled', 'on_trip', 'under_maintenance')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trip_schedules (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null unique references public.tickets(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete restrict,
  requester_role text not null check (requester_role = 'user'),
  driver_id uuid not null references public.profiles(id) on delete restrict,
  vehicle_id uuid not null references public.vehicles(id) on delete restrict,
  scheduled_date date not null,
  departure_at timestamptz not null,
  origin text not null,
  destination text not null,
  purpose text,
  passenger_count integer not null check (passenger_count between 1 and 100),
  driver_name text not null,
  vehicle_plate_number text not null,
  vehicle_model text not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'outbound', 'at_destination', 'returning', 'completed', 'cancelled')),
  approved_by uuid not null references public.profiles(id) on delete restrict,
  arrival_at timestamptz,
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists trip_schedules_driver_day_unique
  on public.trip_schedules (driver_id, scheduled_date)
  where status not in ('completed', 'cancelled');

create unique index if not exists trip_schedules_vehicle_day_unique
  on public.trip_schedules (vehicle_id, scheduled_date)
  where status not in ('completed', 'cancelled');

create index if not exists trip_schedules_requester_idx
  on public.trip_schedules (requester_id, departure_at desc);
create index if not exists trip_schedules_driver_idx
  on public.trip_schedules (driver_id, departure_at desc);
create index if not exists tickets_status_created_at_idx
  on public.tickets (status, created_at desc);

create table if not exists public.trip_status_logs (
  id uuid primary key default gen_random_uuid(),
  trip_schedule_id uuid not null references public.trip_schedules(id) on delete cascade,
  status text not null,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists trip_status_logs_trip_created_at_idx
  on public.trip_status_logs (trip_schedule_id, created_at);

create table if not exists public.vehicle_locations (
  id uuid primary key default gen_random_uuid(),
  trip_schedule_id uuid not null references public.trip_schedules(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_meters double precision check (accuracy_meters is null or accuracy_meters >= 0),
  recorded_at timestamptz not null default now()
);

create index if not exists vehicle_locations_trip_recorded_at_idx
  on public.vehicle_locations (trip_schedule_id, recorded_at desc);

alter table public.vehicles enable row level security;
alter table public.trip_schedules enable row level security;
alter table public.trip_status_logs enable row level security;
alter table public.vehicle_locations enable row level security;

grant select on public.vehicles, public.trip_schedules, public.trip_status_logs, public.vehicle_locations
  to authenticated;
grant insert, update, delete on public.vehicles to authenticated;
revoke insert, update, delete on public.trip_schedules, public.trip_status_logs, public.vehicle_locations
  from anon, authenticated;

drop policy if exists profiles_admin_select_all on public.profiles;
create policy profiles_admin_select_all
  on public.profiles for select to authenticated
  using (public.is_admin());

drop policy if exists tickets_admin_select_all on public.tickets;
create policy tickets_admin_select_all
  on public.tickets for select to authenticated
  using (public.is_admin());

drop policy if exists vehicles_authenticated_select on public.vehicles;
create policy vehicles_authenticated_select
  on public.vehicles for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.trip_schedules schedule
      where schedule.vehicle_id = vehicles.id
        and (schedule.requester_id = auth.uid() or schedule.driver_id = auth.uid())
    )
  );

drop policy if exists vehicles_admin_manage on public.vehicles;
create policy vehicles_admin_manage
  on public.vehicles for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists trip_schedules_related_select on public.trip_schedules;
create policy trip_schedules_related_select
  on public.trip_schedules for select to authenticated
  using (
    requester_id = auth.uid()
    or driver_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists trip_status_logs_related_select on public.trip_status_logs;
create policy trip_status_logs_related_select
  on public.trip_status_logs for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.trip_schedules schedule
      where schedule.id = trip_schedule_id
        and (schedule.requester_id = auth.uid() or schedule.driver_id = auth.uid())
    )
  );

drop policy if exists vehicle_locations_related_select on public.vehicle_locations;
create policy vehicle_locations_related_select
  on public.vehicle_locations for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.trip_schedules schedule
      where schedule.id = trip_schedule_id
        and (schedule.requester_id = auth.uid() or schedule.driver_id = auth.uid())
    )
  );

drop policy if exists vehicle_locations_assigned_driver_insert on public.vehicle_locations;
create policy vehicle_locations_assigned_driver_insert
  on public.vehicle_locations for insert to authenticated
  with check (
    exists (
      select 1
      from public.trip_schedules schedule
      where schedule.id = trip_schedule_id
        and schedule.driver_id = auth.uid()
        and schedule.status in ('outbound', 'at_destination', 'returning')
    )
  );
grant insert on public.vehicle_locations to authenticated;

drop function if exists public.request_trip_ticket(text, text, date, integer);
create or replace function public.request_trip_ticket(
  p_origin text,
  p_destination text,
  p_travel_date date,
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
    format('Your request from %s to %s is pending approval.', trim(p_origin), trim(p_destination))
  );

  return new_ticket_id;
end;
$$;

revoke all on function public.request_trip_ticket(text, text, date, integer, text) from public, anon;
grant execute on function public.request_trip_ticket(text, text, date, integer, text) to authenticated;

create or replace function public.admin_reject_ticket(
  p_ticket_id uuid,
  p_rejection_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ticket_record public.tickets%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can reject trip tickets.';
  end if;
  if p_rejection_reason is not null and length(trim(p_rejection_reason)) > 500 then
    raise exception 'Rejection reason must be 500 characters or fewer.';
  end if;

  select * into ticket_record
  from public.tickets
  where id = p_ticket_id
  for update;
  if not found or ticket_record.status <> 'pending' then
    raise exception 'This ticket is no longer pending review.';
  end if;

  update public.tickets
  set status = 'rejected',
      rejection_reason = nullif(trim(p_rejection_reason), ''),
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_ticket_id;

  insert into public.notifications (user_id, title, message)
  values (
    ticket_record.user_id,
    'Ticket request rejected',
    coalesce(nullif(trim(p_rejection_reason), ''), 'Your trip request was not approved.')
  );
end;
$$;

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
  if vehicle_record.capacity < ticket_record.passenger_count then
    raise exception 'The selected vehicle does not have enough passenger capacity.';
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

  allowed_transition :=
    (schedule_record.status = 'scheduled' and p_new_status = 'outbound')
    or (schedule_record.status = 'outbound' and p_new_status = 'at_destination')
    or (schedule_record.status = 'at_destination' and p_new_status = 'returning')
    or (schedule_record.status = 'returning' and p_new_status = 'completed');
  if not allowed_transition then
    raise exception 'That trip status transition is not allowed.';
  end if;

  update public.trip_schedules
  set status = p_new_status,
      arrival_at = case when p_new_status = 'at_destination' then now() else arrival_at end,
      returned_at = case when p_new_status = 'completed' then now() else returned_at end,
      updated_at = now()
  where id = p_trip_schedule_id;

  insert into public.trip_status_logs (trip_schedule_id, status, updated_by)
  values (p_trip_schedule_id, p_new_status, auth.uid());

  if p_new_status = 'outbound' then
    update public.vehicles set status = 'on_trip', updated_at = now()
    where id = schedule_record.vehicle_id;
  elsif p_new_status = 'completed' then
    update public.tickets set status = 'completed' where id = schedule_record.ticket_id;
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
  end if;

  insert into public.notifications (user_id, title, message)
  values (
    schedule_record.requester_id,
    case p_new_status
      when 'outbound' then 'Trip started'
      when 'at_destination' then 'Driver arrived'
      when 'returning' then 'Return trip started'
      else 'Trip completed'
    end,
    case p_new_status
      when 'outbound' then format('Your trip from %s to %s has started.', schedule_record.origin, schedule_record.destination)
      when 'at_destination' then format('The Driver has arrived at %s.', schedule_record.destination)
      when 'returning' then 'The Driver has started the return journey.'
      else 'The Driver confirmed the return and completed the trip.'
    end
  );
end;
$$;

revoke all on function public.admin_reject_ticket(uuid, text) from public, anon;
revoke all on function public.admin_approve_ticket(uuid, uuid, uuid, date, timestamptz) from public, anon;
revoke all on function public.driver_update_trip_status(uuid, text) from public, anon;
grant execute on function public.admin_reject_ticket(uuid, text) to authenticated;
grant execute on function public.admin_approve_ticket(uuid, uuid, uuid, date, timestamptz) to authenticated;
grant execute on function public.driver_update_trip_status(uuid, text) to authenticated;

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['tickets', 'trip_schedules', 'trip_status_logs', 'vehicle_locations', 'vehicles', 'notifications']
    loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;
