-- Events Connect: Row Level Security. Run 2 of 3, after schema.sql.
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_registrations enable row level security;
alter table public.saved_events enable row level security;
alter table public.contact_messages enable row level security;
alter table public.newsletter_subscribers enable row level security;

-- Column-level limits: users cannot change their own role or email, or re-point a registration.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
revoke update on public.event_registrations from anon, authenticated;
grant update (registration_status) on public.event_registrations to authenticated;

revoke insert, update on public.events from anon, authenticated;
grant insert (organizer_id, title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, currency, contact_email, contact_phone, status) on public.events to authenticated;
grant update (title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, currency, contact_email, contact_phone, status) on public.events to authenticated;

-- profiles
create policy "profiles: read own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles: organizers read their attendees" on public.profiles for select to authenticated using (
  exists (select 1 from public.event_registrations r join public.events e on e.id = r.event_id
          where r.user_id = profiles.id and e.organizer_id = auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- events
create policy "events: public reads published" on public.events for select to anon, authenticated using (status = 'published');
create policy "events: organizer reads own" on public.events for select to authenticated using (organizer_id = auth.uid());
create or replace function public.i_registered(p_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_registrations where event_id = p_event and user_id = auth.uid());
$$;
grant execute on function public.i_registered(uuid) to authenticated;
create policy "events: registered users read" on public.events for select to authenticated using (public.i_registered(id));
create policy "events: organizer inserts own" on public.events for insert to authenticated with check (organizer_id = auth.uid() and public.is_organizer());
create policy "events: organizer updates own" on public.events for update to authenticated using (organizer_id = auth.uid()) with check (organizer_id = auth.uid());
create policy "events: organizer deletes own" on public.events for delete to authenticated using (organizer_id = auth.uid());

-- event_registrations
create policy "registrations: read own" on public.event_registrations for select to authenticated using (user_id = auth.uid());
create policy "registrations: organizer reads for own events" on public.event_registrations for select to authenticated using (
  exists (select 1 from public.events e where e.id = event_id and e.organizer_id = auth.uid()));
create policy "registrations: insert own for open events" on public.event_registrations for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.events e where e.id = event_id and e.status = 'published' and e.end_datetime > now()));
create policy "registrations: update own" on public.event_registrations for update to authenticated using (user_id = auth.uid()) with check (
  user_id = auth.uid() and (registration_status = 'cancelled' or exists (
    select 1 from public.events e where e.id = event_id and e.status = 'published' and e.end_datetime > now())));
create policy "registrations: delete own" on public.event_registrations for delete to authenticated using (user_id = auth.uid());

-- saved_events
create policy "saved: read own" on public.saved_events for select to authenticated using (user_id = auth.uid());
create policy "saved: insert own" on public.saved_events for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.events e where e.id = event_id and e.status = 'published'));
create policy "saved: delete own" on public.saved_events for delete to authenticated using (user_id = auth.uid());

-- contact_messages and newsletter_subscribers: anyone may submit, nobody can read via the API.
create policy "contact: anyone inserts" on public.contact_messages for insert to anon, authenticated with check (true);
create policy "newsletter: anyone inserts" on public.newsletter_subscribers for insert to anon, authenticated with check (true);

-- ---------- Data API grants (required on newer Supabase projects) ----------
grant usage on schema public to anon, authenticated;
grant select on public.events to anon, authenticated;
grant delete on public.events to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, delete on public.event_registrations to authenticated;
grant select, insert, delete on public.saved_events to authenticated;
grant insert on public.contact_messages to anon, authenticated;
grant insert on public.newsletter_subscribers to anon, authenticated;
grant select on public.organizer_public to anon, authenticated;
-- Column-level write access (re-asserted so organizers still cannot touch is_featured, slug or organizer_id on update)
grant insert (organizer_id, title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, currency, contact_email, contact_phone, status) on public.events to authenticated;
grant update (title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, currency, contact_email, contact_phone, status) on public.events to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
grant update (registration_status) on public.event_registrations to authenticated;
-- Functions used by the site and by policies
grant execute on function public.is_organizer() to authenticated;
grant execute on function public.get_attendee_count(uuid) to anon, authenticated;
grant execute on function public.become_organizer() to authenticated;
do $$ begin
  if to_regprocedure('public.i_registered(uuid)') is not null then
    execute 'grant execute on function public.i_registered(uuid) to authenticated';
  end if;
end $$;
