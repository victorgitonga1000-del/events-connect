-- Phase 4 migration. Run ONCE in the SQL Editor (fresh installs: policies.sql already includes this).
-- Lets people still see an event they registered for after the organizer cancels or unpublishes it.
create or replace function public.i_registered(p_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_registrations where event_id = p_event and user_id = auth.uid());
$$;
grant execute on function public.i_registered(uuid) to authenticated;
create policy "events: registered users read" on public.events for select to authenticated using (public.i_registered(id));
