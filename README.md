# Events Connect

Event discovery and management for Kenya, built to grow internationally. Vanilla HTML, CSS and JavaScript on the front end; Supabase (Postgres, Auth, Storage, Row Level Security) as the backend; Cloudflare Pages for hosting. No frontend framework.

## Features
- Browse, search and filter upcoming events (name, location, category, date, free/paid, in person/online, sort)
- Shareable event pages with registration, saved events and a share button (Web Share API with clipboard fallback)
- Accounts: sign up, log in, forgot and reset password, profile and avatar
- Attendee dashboard: upcoming events, registrations, saved events, settings
- Organizer dashboard: create, edit, publish, unpublish, cancel and delete events; cover image upload; attendee lists with CSV export
- About and Contact pages (contact messages are stored in Supabase)

## Project structure
```
index.html discover.html event.html login.html signup.html forgot-password.html reset-password.html
dashboard.html organizer-dashboard.html create-event.html about.html contact.html
css/        global, components, homepage, pages, auth, dashboard, organizer, static, responsive
js/         supabase, auth, events, registrations, saved-events, organizer, uploads, ui, utils + one script per page
supabase/   schema.sql, policies.sql, storage.sql, sample data, migrations
scripts/    build.js (production build)
functions/  reserved for Cloudflare Pages Functions (none needed yet)
_headers    security headers for Cloudflare Pages
```

## Assumptions
- Free events register instantly. Paid events (KES) are charged through Paystack (card and M-Pesa) and register the buyer once the payment is verified.
- Money from ticket sales settles to the platform's Paystack account. Paying organizers out is a manual, separate process for now (see Payments below).
- An event has one date with start and end times. Times display in each visitor's browser time zone.
- Anyone can choose "organizer" at signup or upgrade later. Admin rights are only granted by SQL.
- Admins feature events with SQL (see below). Organizers cannot feature their own events.

## 1. Supabase setup (fresh project)
1. Create a project at supabase.com.
2. SQL Editor: run `supabase/schema.sql`, then `supabase/policies.sql`, then `supabase/storage.sql`, in that order. These files already include the Phase 3 and 4 changes and the Data API grants newer Supabase projects require (also available separately as `supabase/grants.sql`). The `phase3_migration.sql` and `phase4_migration.sql` files are only for databases created from older versions.
   Then run `supabase/phase7_migration.sql` once (orders table, server access for functions, paid-ticket rules, Turnstile-protected contact form).
3. Project Settings > API: copy the **Project URL** (ending `.supabase.co`, nothing after it) and the **publishable (anon) key**.
4. Authentication > URL Configuration: set the Site URL to your site, and add these Redirect URLs for every address you use (local and production). Add both forms because Cloudflare Pages serves clean URLs:
   `/login.html`, `/login`, `/reset-password.html`, `/reset-password`
5. Authentication > Providers > Email: keep **Confirm email** on in production. Supabase's built-in email sender is heavily rate limited, so configure your own SMTP (Authentication > SMTP Settings) before launch.
6. Make yourself an admin: `update public.profiles set role = 'admin' where email = 'you@example.com';`
7. Feature an event: `update public.events set is_featured = true where slug like 'event-slug-%';`
8. Read contact messages and newsletter signups in Table Editor (`contact_messages`, `newsletter_subscribers`). They are not readable through the public API.

Optional sample data: create an account first, then run `supabase/seed_sample_events.sql`. Remove it before launch with `delete from public.events where description like '%[SAMPLE]%';`

## 2. Run locally
1. Copy `js/config.example.js` to `js/config.js` and fill in the URL and publishable key. This file is gitignored.
2. Serve the folder with VS Code **Live Server**, or run `npm run dev` (uses `serve`, which also mimics Cloudflare's clean URLs).
3. Add your local address (for example `http://localhost:5500` or `http://localhost:3000`) to Supabase's Site URL and Redirect URLs.

## 3. Deploy to Cloudflare Pages
1. Push the project to GitHub (`git init`, commit, create a repository, push). `js/config.js` and `.env` are gitignored, so no keys are committed.
2. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git, and choose the repository.
3. Build settings: framework preset **None**, build command `npm run build`, build output directory `dist`.
4. Environment variables (Settings > Variables and Secrets), for Production and Preview:
   - `SUPABASE_URL` = your Project URL
   - `SUPABASE_PUBLISHABLE_KEY` = your publishable (anon) key
   The build writes these into `dist/js/config.js` and refuses to build if it detects a secret or service_role key.
5. Deploy. Every push to the main branch redeploys.
6. Add the new `*.pages.dev` address (and your custom domain) to Supabase's Site URL and Redirect URLs.

### Custom domain
Pages project > Custom domains > Set up a domain. If the domain's DNS is on Cloudflare, records and HTTPS are created automatically. Otherwise add the CNAME record Cloudflare shows at your DNS provider. Then update Supabase's Site URL and Redirect URLs to the custom domain.

### Server-side functions
Everything private runs in Cloudflare Pages Functions (`functions/api/`), which Cloudflare deploys automatically from the repository root next to the static site. They hold the secret keys; browser code never sees them. See "Payments, email and spam protection" below.

### Security headers
`_headers` sets standard hardening headers and a Content Security Policy in **report-only** mode so it can't break your site. After testing every page with the browser console open and seeing no CSP warnings, rename the header to `Content-Security-Policy` to enforce it.

## 4. Payments, email and spam protection
Four server functions in `functions/api/` do the work: `contact` (Turnstile + storing messages), `checkout` and `verify-payment` and `paystack-webhook` (paid tickets), and `cancel-event` (cancels and emails attendees).

### Environment variables (Cloudflare Pages > Settings > Variables and Secrets)
| Name | Type | Used for |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | plain | site build and functions |
| `TURNSTILE_SITE_KEY` | plain | contact form widget (public) |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret** | functions only: Settings > API Keys > secret key |
| `TURNSTILE_SECRET_KEY` | **secret** | verifying the spam check |
| `PAYSTACK_SECRET_KEY` | **secret** | creating and verifying payments (`sk_test_...` until you go live) |
| `RESEND_API_KEY` | **secret** | sending cancellation emails |
| `EMAIL_FROM` | plain | e.g. `Events Connect <no-reply@yourdomain.com>` (domain verified in Resend) |
| `PAYSTACK_CURRENCIES` | plain, optional | currencies your Paystack account can charge (default `KES`) |
| `SITE_URL` | plain, optional | public address used in emails and payment return links |

### Cloudflare Turnstile (contact form)
Cloudflare dashboard > Turnstile > Add widget, add your domain, copy the site key and secret key into the variables above. For local testing use Cloudflare's test keys (in `.dev.vars.example`), which always pass.

### Paystack (paid tickets)
1. Create a Paystack account for Kenya and copy the **test** secret key. Paystack must approve your business before live payments.
2. Settings > API Keys & Webhooks: set the webhook URL to `https://YOUR-DOMAIN/api/paystack-webhook`.
3. Enable the M-Pesa / mobile money channel if your account offers it. Card payments work without it.
4. Test the whole flow with test keys, then switch to live keys.

How it works: the browser asks `/api/checkout`, which reads the price from the database (never from the browser), creates a pending order and returns Paystack's checkout link. After payment, Paystack sends a signed webhook and the buyer lands on `payment-complete.html`; both paths re-verify the payment with Paystack (amount, currency, success) before marking the order paid and registering the buyer. Database rules also stop anyone registering for a paid event without a verified payment.

**Money and refunds.** All payments settle to your Paystack account, so you hold organizers' ticket money. Decide how and when you pay organizers out, whether you charge a fee, and how refunds work, and check any licensing or tax obligations that apply to collecting money for others. Refunds are made manually in the Paystack dashboard. If this becomes a core part of the business, look at Paystack subaccounts or split payments so organizers are paid directly.

### Cancellation emails (Resend)
Create a Resend account, verify your sending domain, create an API key and set `RESEND_API_KEY` and `EMAIL_FROM`. When an organizer cancels a published event, `/api/cancel-event` cancels it and emails each registered attendee separately (attendees never see each other's addresses). If email isn't configured the event still cancels and the organizer is told that nobody was emailed.

### Testing the functions
- `npm test` runs automated tests of every function against mocked Supabase, Paystack, Turnstile and Resend.
- `npm run dev:full` builds the site and serves it with the functions locally using Wrangler. Copy `.dev.vars.example` to `.dev.vars` first. Plain Live Server cannot run `/api/*`, so the contact form, paid checkout and cancel-event emails only work through `dev:full` or a deployment.

## Security summary
- Row Level Security is on for every table. Public users read only published events; organizers write only their own; users see only their own registrations and saved events.
- Database constraints block publishing events with missing essentials, duplicate registrations and invalid data.
- Users cannot change their own role or email, and organizers cannot set `is_featured`.
- Storage: public read by URL (no listing); uploads limited to a user's own folder, 5 MB, JPEG/PNG/WebP.
- All user text is HTML-escaped when rendered; login redirects only go to local pages.
- Only the publishable key reaches the browser.

## Known limitations
- Online-event join links are stored in a publicly readable column (the page only reveals them to registered users).
- The contact form is protected by Turnstile, a honeypot and server-side validation. The newsletter signup still writes directly to the database with length limits only.
- Replaced images stay in storage; no multi-day events; no automatic refunds; payments are KES only; one ticket per person per event; if an organizer changes the price after people have registered, existing registrations are not affected.
- The `organizer_public` view runs with the view owner's rights on purpose (so visitors see organizer names without emails). Supabase's linter may flag this.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| "Can't reach the server" on signup | `SUPABASE_URL` has a path such as `/rest/v1/`, or is mistyped |
| "Couldn't load events" | `phase3_migration.sql` (or the fresh `schema.sql`) not run; check the Network tab response |
| Password reset link fails | Reset URL missing from Supabase Redirect URLs |
| Build fails on Cloudflare | Environment variables missing or the key is a secret key |
| 403 "permission denied for table" on any request | Supabase projects created after May 30, 2026 don't expose new tables automatically. Run `supabase/grants.sql` |
| Contact form says "Spam protection isn't configured" | `TURNSTILE_SITE_KEY` missing from the build environment |
| Paid checkout, contact form or cancel-event shows "needs the deployed site" | Functions aren't running: deploy, or use `npm run dev:full` |
| Paid, but not registered | Check `orders` in Supabase and the Paystack webhook log; the buyer's `payment-complete` page also retries verification |
| Images missing on events | `storage.sql` not run, or the bucket isn't named `event-images` |
