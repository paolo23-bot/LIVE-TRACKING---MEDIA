alter table public.trip_schedules
  add column if not exists guard_departed_at timestamptz,
  add column if not exists guard_departed_by uuid references public.profiles(id) on delete set null,
  add column if not exists guard_returned_by uuid references public.profiles(id) on delete set null;

drop policy if exists tickets_guard_select_approved on public.tickets;
create policy tickets_guard_select_approved
  on public.tickets for select to authenticated
  using (
    status in ('approved', 'completed')
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'guard'
    )
  );

drop policy if exists trip_schedules_guard_select on public.trip_schedules;
create policy trip_schedules_guard_select
  on public.trip_schedules for select to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'guard'
    )
  );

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
    raise exception 'Only a Guard can confirm a trip departure.';
  end if;

  select * into schedule_record
  from public.trip_schedules
  where id = p_trip_schedule_id
  for update;
  if not found or schedule_record.status <> 'scheduled'
     or schedule_record.guard_departed_at is not null then
    raise exception 'This trip is no longer waiting for Guard departure confirmation.';
  end if;

  update public.trip_schedules
  set guard_departed_at = now(),
      guard_departed_by = auth.uid(),
      updated_at = now()
  where id = p_trip_schedule_id
  returning guard_departed_at into confirmed_at;

  insert into public.trip_status_logs (trip_schedule_id, status, updated_by)
  values (p_trip_schedule_id, 'departure_confirmed', auth.uid());

  insert into public.notifications (user_id, title, message)
  values
    (
      schedule_record.driver_id,
      'Guard confirmed departure',
      format('A Guard confirmed your departure from %s to %s.', schedule_record.origin, schedule_record.destination)
    ),
    (
      schedule_record.requester_id,
      'Trip departure confirmed',
      format('Your trip from %s to %s has left the checkpoint.', schedule_record.origin, schedule_record.destination)
    );

  return confirmed_at;
end;
$$;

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
     or schedule_record.status not in ('outbound', 'at_destination', 'returning')
     or schedule_record.guard_departed_at is null
     or schedule_record.returned_at is not null then
    raise exception 'This trip is not eligible for Guard return confirmation.';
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

  if schedule_record.status = 'scheduled'
     and p_new_status = 'outbound'
     and schedule_record.guard_departed_at is null then
    raise exception 'A Guard must confirm and log the departure before the trip can start.';
  end if;
  if schedule_record.status = 'returning' and p_new_status = 'completed' then
    raise exception 'A Guard must confirm and log the vehicle return before the trip can be completed.';
  end if;

  allowed_transition :=
    (schedule_record.status = 'scheduled' and p_new_status = 'outbound')
    or (schedule_record.status = 'outbound' and p_new_status = 'at_destination')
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

  if p_new_status = 'outbound' then
    update public.vehicles set status = 'on_trip', updated_at = now()
    where id = schedule_record.vehicle_id;
  end if;

  insert into public.notifications (user_id, title, message)
  values (
    schedule_record.requester_id,
    case p_new_status
      when 'outbound' then 'Trip started'
      when 'at_destination' then 'Driver arrived'
      else 'Return trip started'
    end,
    case p_new_status
      when 'outbound' then format('Your trip from %s to %s has started.', schedule_record.origin, schedule_record.destination)
      when 'at_destination' then format('The Driver has arrived at %s.', schedule_record.destination)
      else 'The Driver has started the return journey.'
    end
  );
end;
$$;

revoke all on function public.guard_confirm_trip_departure(uuid) from public, anon, authenticated;
revoke all on function public.guard_confirm_trip_return(uuid) from public, anon, authenticated;
grant execute on function public.guard_confirm_trip_departure(uuid) to authenticated;
grant execute on function public.guard_confirm_trip_return(uuid) to authenticated;

revoke all on function public.driver_update_trip_status(uuid, text) from public, anon;
grant execute on function public.driver_update_trip_status(uuid, text) to authenticated;
