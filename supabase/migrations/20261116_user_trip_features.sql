do $$
begin
  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'tickets', 'trips', 'notifications')
  ) then
    raise exception
      'Existing access policies were found on passenger tables. Review and merge this migration with the existing Driver/Admin policies before applying it.';
  end if;
end;
$$;

alter table public.tickets
  add column if not exists origin text,
  add column if not exists destination text,
  add column if not exists travel_date date,
  add column if not exists passenger_count integer not null default 1,
  add column if not exists status text not null default 'pending',
  add column if not exists created_at timestamptz not null default now();

alter table public.tickets
  drop constraint if exists tickets_status_check;

alter table public.tickets
  add constraint tickets_status_check
  check (status in (
    'pending',
    'approved',
    'rejected',
    'completed',
    'cancelled',
    'confirmed',
    'waiting',
    'review'
  ));

alter table public.tickets
  alter column id set default gen_random_uuid();

alter table public.notifications
  add column if not exists message text,
  add column if not exists is_read boolean not null default false,
  add column if not exists created_at timestamptz not null default now();

alter table public.notifications
  alter column id set default gen_random_uuid();

alter table public.trips
  add column if not exists origin text,
  add column if not exists destination text,
  add column if not exists departure_at timestamptz,
  add column if not exists arrival_at timestamptz,
  add column if not exists status text not null default 'scheduled',
  add column if not exists vehicle text,
  add column if not exists driver_name text,
  add column if not exists current_location text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists progress integer,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    new.email,
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.request_trip_ticket(
  p_origin text,
  p_destination text,
  p_travel_date date,
  p_passenger_count integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_ticket_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in before requesting a ticket.';
  end if;

  if nullif(trim(p_origin), '') is null or nullif(trim(p_destination), '') is null then
    raise exception 'Pickup and destination are required.';
  end if;

  if p_travel_date is null or p_travel_date < current_date then
    raise exception 'Travel date cannot be in the past.';
  end if;

  if p_passenger_count is null or p_passenger_count < 1 or p_passenger_count > 8 then
    raise exception 'Passenger count must be between 1 and 8.';
  end if;

  insert into public.tickets (
    ticket_code,
    user_id,
    origin,
    destination,
    travel_date,
    passenger_count,
    status
  )
  values (
    format('TKT-%s', upper(replace(gen_random_uuid()::text, '-', ''))),
    auth.uid(),
    trim(p_origin),
    trim(p_destination),
    p_travel_date,
    p_passenger_count,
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

create or replace function public.notify_passenger_ticket_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if lower(coalesce(new.status, '')) in ('approved', 'booked', 'confirmed')
     and lower(coalesce(old.status, '')) not in ('approved', 'booked', 'confirmed') then
    insert into public.notifications (user_id, title, message)
    values (
      new.user_id,
      'Ticket confirmed',
      format(
        'Your trip from %s to %s on %s is confirmed.',
        coalesce(new.origin, 'your pickup location'),
        coalesce(new.destination, 'your destination'),
        coalesce(new.travel_date::text, 'the requested date')
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists ticket_confirmation_notification on public.tickets;
create trigger ticket_confirmation_notification
  after update of status on public.tickets
  for each row
  when (old.status is distinct from new.status)
  execute function public.notify_passenger_ticket_confirmed();

alter table public.profiles enable row level security;
alter table public.tickets enable row level security;
alter table public.trips enable row level security;
alter table public.notifications enable row level security;

revoke all on table public.profiles, public.tickets, public.trips, public.notifications from anon, public;
revoke insert on table public.tickets, public.notifications from authenticated;
revoke update on table public.notifications from authenticated;
grant select on table public.profiles, public.tickets, public.trips, public.notifications to authenticated;
grant update on table public.profiles, public.trips to authenticated;
grant update (is_read) on table public.notifications to authenticated;

create policy profiles_select_own
  on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_update_own
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy tickets_select_own
  on public.tickets for select to authenticated
  using (user_id = auth.uid());

create policy trips_select_related
  on public.trips for select to authenticated
  using (user_id = auth.uid() or driver_id = auth.uid());
create policy trips_driver_update
  on public.trips for update to authenticated
  using (driver_id = auth.uid()) with check (driver_id = auth.uid());

create policy notifications_select_own
  on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update_own
  on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.request_trip_ticket(text, text, date, integer) from public, anon;
revoke all on function public.notify_passenger_ticket_confirmed() from public, anon, authenticated;
grant execute on function public.request_trip_ticket(text, text, date, integer) to authenticated;
