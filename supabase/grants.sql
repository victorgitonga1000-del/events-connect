-- Data API grants. Safe to run more than once.
-- Supabase projects created after May 30, 2026 no longer expose new tables to the browser automatically,
-- so every table, view and function the site uses needs an explicit grant. Row Level Security still decides
-- which rows each person can see; these grants only let the request reach the table.
grant usage on schema public to anon, authenticated;

-- Tables
grant select on public.events to anon, authenticated;
grant delete on public.events to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, delete on public.event_registrations to authenticated;
grant select, insert, delete on public.saved_events to authenticated;
-- contact_messages is written by the /api/contact function only (see phase7_migration.sql)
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
