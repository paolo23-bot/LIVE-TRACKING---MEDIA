create or replace function public.admin_reassign_ticket_requester(
  p_ticket_id uuid,
  p_requester_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ticket_record public.tickets%rowtype;
  schedule_record public.trip_schedules%rowtype;
  requester_exists boolean;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an Admin can reassign a trip requester.';
  end if;
  if p_ticket_id is null or p_requester_id is null then
    raise exception 'Choose a trip and a registered User account.';
  end if;

  select * into ticket_record
  from public.tickets
  where id = p_ticket_id
  for update;
  if not found then
    raise exception 'The trip ticket could not be found.';
  end if;

  select exists (
    select 1
    from public.profiles
    where id = p_requester_id
      and role = 'user'
  ) into requester_exists;
  if not requester_exists then
    raise exception 'Choose a registered User account.';
  end if;

  update public.tickets
  set user_id = p_requester_id
  where id = p_ticket_id;

  select * into schedule_record
  from public.trip_schedules
  where ticket_id = p_ticket_id
  for update;
  if found then
    update public.trip_schedules
    set requester_id = p_requester_id,
        requester_role = 'user',
        updated_at = now()
    where id = schedule_record.id;
  end if;
end;
$$;

revoke all on function public.admin_reassign_ticket_requester(uuid, uuid) from public, anon;
grant execute on function public.admin_reassign_ticket_requester(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
