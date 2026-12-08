-- Phase 7 migration: paid tickets (orders), server-side access for Pages Functions, Turnstile-protected contact form.
-- Run once, after schema.sql, policies.sql and storage.sql (fresh installs too).

-- 1. Orders: written only by the server; people can read their own, organizers can read orders for their events.
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  event_id uuid references public.events(id) on delete set null,
  event_title text not null,
  user_id uuid references public.profiles(id) on delete set null,
  user_email text,
  amount numeric(10,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  provider text not null default 'paystack',
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists orders_event_idx on public.orders (event_id);
create index if not exists orders_user_event_idx on public.orders (user_id, event_id);
alter table public.orders enable row level security;
drop policy if exists "orders: read own" on public.orders;
drop policy if exists "orders: organizer reads own events" on public.orders;
create policy "orders: read own" on public.orders for select to authenticated using (user_id = auth.uid());
create policy "orders: organizer reads own events" on public.orders for select to authenticated using (
  exists (select 1 from public.events e where e.id = orders.event_id and e.organizer_id = auth.uid()));
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;

-- 2. The service role (used only by server functions) needs explicit grants on newer Supabase projects.
grant usage on schema public to service_role;
grant select, update on public.events to service_role;
grant select, insert, update on public.event_registrations to service_role;
grant select on public.profiles to service_role;
grant select, insert, update on public.orders to service_role;
grant insert on public.contact_messages to service_role;

-- 3. Paid events can only be joined through a verified payment, never by a direct database insert.
drop policy if exists "registrations: insert own for open events" on public.event_registrations;
create policy "registrations: insert own for open events" on public.event_registrations for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.events e where e.id = event_id and e.status = 'published' and e.end_datetime > now() and e.price = 0));
drop policy if exists "registrations: update own" on public.event_registrations;
create policy "registrations: update own" on public.event_registrations for update to authenticated using (user_id = auth.uid()) with check (
  user_id = auth.uid() and (registration_status = 'cancelled' or exists (
    select 1 from public.events e where e.id = event_id and e.status = 'published' and e.end_datetime > now() and e.price = 0)));

-- 4. Contact messages now arrive through /api/contact (Turnstile). Close the direct door.
drop policy if exists "contact: anyone inserts" on public.contact_messages;
revoke insert on public.contact_messages from anon, authenticated;
