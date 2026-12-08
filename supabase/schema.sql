-- Events Connect: schema. Run 1 of 3 (then policies.sql, then storage.sql) in the Supabase SQL Editor.

-- ---------- Helpers ----------
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text not null,
  avatar_url text,
  role text not null default 'attendee' check (role in ('attendee','organizer','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

-- Create a profile automatically at signup. Only 'attendee' or 'organizer' can be chosen; admin is set manually in SQL.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120),
          case when new.raw_user_meta_data->>'role' = 'organizer' then 'organizer' else 'attendee' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Lets an attendee upgrade themselves to organizer (the only role change a user can make).
create or replace function public.become_organizer() returns void language sql security definer set search_path = public as $$
  update public.profiles set role = 'organizer' where id = auth.uid() and role = 'attendee';
$$;

create or replace function public.is_organizer() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('organizer','admin'));
$$;

-- ---------- events ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 150),
  slug text not null unique,
  description text not null default '' check (char_length(description) <= 10000),
  category text not null check (category in ('music','gospel','conference','networking','wedding','workshop','festival','sports','campus','community','other')),
  cover_image_url text,
  start_datetime timestamptz not null,
  end_datetime timestamptz not null,
  venue text check (char_length(venue) <= 200),
  city text check (char_length(city) <= 100),
  event_type text not null default 'physical' check (event_type in ('physical','online')),
  online_url text check (online_url is null or online_url ~* '^https?://'),
  price numeric(10,2) not null default 0 check (price >= 0),
  currency text not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  contact_email text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_phone text check (char_length(contact_phone) <= 30),
  status text not null default 'draft' check (status in ('draft','published','cancelled')),
  is_featured boolean not null default false,  -- admin-only, set via SQL
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_end_after_start check (end_datetime > start_datetime),
  -- Database-level guard: an event cannot be published with missing essentials.
  constraint events_publish_requires_essentials check (
    status <> 'published' or (
      char_length(description) >= 20 and cover_image_url is not null and (
        (event_type = 'physical' and coalesce(venue, '') <> '' and coalesce(city, '') <> '')
        or (event_type = 'online' and coalesce(online_url, '') <> '')))
  )
);
create index events_organizer_idx on public.events (organizer_id);
create index events_status_start_idx on public.events (status, start_datetime);
create index events_category_idx on public.events (category);
create index events_city_idx on public.events (lower(city));

create or replace function public.events_set_slug() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.slug := trim(both '-' from regexp_replace(lower(new.title), '[^a-z0-9]+', '-', 'g')) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
  else
    new.slug := old.slug;  -- shareable URLs never change
  end if;
  return new;
end $$;
create trigger events_slug before insert or update on public.events for each row execute function public.events_set_slug();
create trigger events_updated before update on public.events for each row execute function public.set_updated_at();

-- ---------- event_registrations ----------
create table public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  registration_status text not null default 'registered' check (registration_status in ('registered','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)   -- prevents duplicate registrations; re-registering flips status back
);
create index registrations_user_idx on public.event_registrations (user_id);
create trigger registrations_updated before update on public.event_registrations for each row execute function public.set_updated_at();

-- ---------- saved_events ----------
create table public.saved_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index saved_user_idx on public.saved_events (user_id);

-- ---------- contact_messages ----------
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  subject text not null check (char_length(subject) between 3 and 150),
  message text not null check (char_length(message) between 10 and 5000),
  created_at timestamptz not null default now()
);

-- ---------- newsletter_subscribers ----------
create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  created_at timestamptz not null default now()
);
create unique index newsletter_email_idx on public.newsletter_subscribers (lower(email));

-- ---------- Public read helpers ----------
-- Attendee counts for published events (registrations themselves stay private).
create or replace function public.get_attendee_count(p_event_id uuid) returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.event_registrations r join public.events e on e.id = r.event_id
  where r.event_id = p_event_id and r.registration_status = 'registered' and e.status = 'published';
$$;
grant execute on function public.get_attendee_count(uuid) to anon, authenticated;
grant execute on function public.become_organizer() to authenticated;

-- Safe public organizer info (no email). Only organizers with a published or cancelled event appear.
create view public.organizer_public with (security_invoker = false) as
  select p.id, p.full_name, p.avatar_url from public.profiles p
  where exists (select 1 from public.events e where e.organizer_id = p.id and e.status in ('published','cancelled'));
grant select on public.organizer_public to anon, authenticated;
