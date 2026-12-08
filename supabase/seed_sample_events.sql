-- SAMPLE DATA for development only. Run after you have created an account on the site.
-- Dates are relative to today. Remove later with:
--   delete from public.events where description like '%[SAMPLE]%';
do $$
declare uid uuid;
begin
  select id into uid from public.profiles order by created_at limit 1;
  if uid is null then raise exception 'Create an account on the site first, then run this file.'; end if;
  update public.profiles set role = 'organizer' where id = uid and role = 'attendee';

  insert into public.events (organizer_id, title, description, category, cover_image_url, start_datetime, end_datetime, venue, city, event_type, online_url, price, status, is_featured) values
  (uid, 'Nairobi Gospel Praise Night', E'An evening of worship, live choirs and testimonies for the whole family.\n\n[SAMPLE]', 'gospel', 'https://picsum.photos/seed/ec-gospel/1200/750', date_trunc('day', now()) + interval '6 days 15 hours', date_trunc('day', now()) + interval '6 days 19 hours', 'Community Church Hall, Ngong Road', 'Nairobi', 'physical', null, 0, 'published', true),
  (uid, 'Kenya Tech & Startup Summit', E'Two tracks of talks, a startup pitch stage and plenty of time to meet founders and investors.\n\n[SAMPLE]', 'conference', 'https://picsum.photos/seed/ec-summit/1200/750', date_trunc('day', now()) + interval '14 days 6 hours', date_trunc('day', now()) + interval '14 days 14 hours', 'Conference Centre, CBD', 'Nairobi', 'physical', null, 2500, 'published', true),
  (uid, 'Mombasa Beach Music Festival', E'Live bands, DJs and food stalls on the coast. Gates open at midday.\n\n[SAMPLE]', 'music', 'https://picsum.photos/seed/ec-beach/1200/750', date_trunc('day', now()) + interval '21 days 9 hours', date_trunc('day', now()) + interval '21 days 19 hours', 'Nyali Beach Grounds', 'Mombasa', 'physical', null, 1500, 'published', true),
  (uid, 'Lakeside Business Networking Breakfast', E'Meet local business owners over breakfast. Bring plenty of business cards.\n\n[SAMPLE]', 'networking', 'https://picsum.photos/seed/ec-network/1200/750', date_trunc('day', now()) + interval '9 days 4 hours', date_trunc('day', now()) + interval '9 days 7 hours', 'Lakeside Conference Hall', 'Kisumu', 'physical', null, 1000, 'published', false),
  (uid, 'Beginner Photography Workshop', E'Learn exposure, composition and editing with your own phone or camera.\n\n[SAMPLE]', 'workshop', 'https://picsum.photos/seed/ec-photo/1200/750', date_trunc('day', now()) + interval '11 days 6 hours', date_trunc('day', now()) + interval '11 days 12 hours', 'Creative Hub, Kenyatta Avenue', 'Nakuru', 'physical', null, 800, 'published', false),
  (uid, 'Personal Finance Masterclass (Online)', E'A live online session on budgeting, saving and investing in Kenya.\n\n[SAMPLE]', 'workshop', 'https://picsum.photos/seed/ec-finance/1200/750', date_trunc('day', now()) + interval '5 days 15 hours', date_trunc('day', now()) + interval '5 days 17 hours', null, null, 'online', 'https://example.com/join-sample', 0, 'published', false),
  (uid, 'Campus Careers Fair', E'Employers, internships and CV clinics for final-year students.\n\n[SAMPLE]', 'campus', 'https://picsum.photos/seed/ec-careers/1200/750', date_trunc('day', now()) + interval '16 days 6 hours', date_trunc('day', now()) + interval '16 days 13 hours', 'University Main Hall', 'Eldoret', 'physical', null, 0, 'published', false),
  (uid, 'Community Clean-up Day', E'Gloves and bags provided. Join your neighbours for a morning of clean-up and tea.\n\n[SAMPLE]', 'community', 'https://picsum.photos/seed/ec-cleanup/1200/750', date_trunc('day', now()) + interval '8 days 5 hours', date_trunc('day', now()) + interval '8 days 8 hours', 'Forest Gate Car Park', 'Nairobi', 'physical', null, 0, 'published', false),
  (uid, 'Sunday 10K Fun Run', E'A friendly 10K and 5K run for all fitness levels, with medals at the finish.\n\n[SAMPLE]', 'sports', 'https://picsum.photos/seed/ec-run/1200/750', date_trunc('day', now()) + interval '12 days 3 hours', date_trunc('day', now()) + interval '12 days 7 hours', 'City Park', 'Nairobi', 'physical', null, 500, 'published', false);
end $$;
