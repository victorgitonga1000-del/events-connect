-- Phase 3 migration. Run this ONCE if you already ran schema.sql and policies.sql from Phase 2.
-- (Fresh installs: schema.sql and policies.sql already include these changes; skip this file.)
alter table public.events add column if not exists is_featured boolean not null default false;

-- Organizers may write event details, but never is_featured (admin-only) or slug/organizer_id changes.
revoke insert, update on public.events from anon, authenticated;
grant insert (organizer_id, title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, currency, contact_email, contact_phone, status) on public.events to authenticated;
grant update (title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, currency, contact_email, contact_phone, status) on public.events to authenticated;
-- To feature an event (SQL editor): update public.events set is_featured = true where slug like 'my-event-%';
