create or replace function public.delete_profile_history_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.role = 'admin' then
    raise exception 'Admin accounts cannot be deleted.';
  end if;

  delete from public.trip_status_logs
  where updated_by = old.id;

  delete from public.tickets as ticket
  where ticket.user_id = old.id
    or ticket.reviewed_by = old.id
    or exists (
      select 1
      from public.trip_schedules as schedule
      where schedule.ticket_id = ticket.id
        and (
          schedule.requester_id = old.id
          or schedule.driver_id = old.id
          or schedule.approved_by = old.id
        )
    );

  delete from public.trip_schedules
  where requester_id = old.id
    or driver_id = old.id
    or approved_by = old.id;

  if to_regclass('public.trips') is not null then
    execute 'delete from public.trips where user_id = $1 or driver_id = $1'
      using old.id;
  end if;

  return old;
end;
$$;

revoke all on function public.delete_profile_history_before_delete() from public, anon, authenticated;

drop trigger if exists before_delete_profile_history on public.profiles;
create trigger before_delete_profile_history
  before delete on public.profiles
  for each row execute function public.delete_profile_history_before_delete();
