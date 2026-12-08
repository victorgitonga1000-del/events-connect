# Testing checklist
Tick each item on desktop and on a phone-width window. Keep the browser console (F12) open and note any red errors.

## Setup
- [ ] `schema.sql`, `policies.sql`, `storage.sql` ran without errors
- [ ] Two test accounts exist: one attendee, one organizer

## Accounts
- [ ] Sign up with invalid email / short password shows inline errors
- [ ] Sign up succeeds; a row appears in `profiles` with the chosen role
- [ ] Duplicate email shows "already registered"
- [ ] Wrong password shows a friendly error; right password logs in and shows Dashboard + Log out in the header
- [ ] Forgot password sends an email; the link opens the reset page; the new password works
- [ ] Opening a reset page without a valid link shows the "invalid or expired" message
- [ ] Opening `dashboard.html` while logged out redirects to login, then returns after login
- [ ] Log out works and private pages are blocked again

## Discovery
- [ ] Homepage shows featured, upcoming and nearby events (or tidy empty states)
- [ ] City chips switch the nearby list
- [ ] Discover: search by name, search by location, each filter, sort, Clear filters
- [ ] Filtered URL can be copied into a new tab and gives the same results
- [ ] "Load more" appears only when there are more than 12 results
- [ ] Event page opens from a card; unknown slug shows "Event not found"

## Attendee features
- [ ] Register, see "You're registered", count increases; cancel; register again (no duplicate row in the table)
- [ ] Logged-out visitors are sent to login and returned to the same event
- [ ] Save and unsave an event; it appears and disappears in the dashboard
- [ ] Share button: copies the link on desktop, opens the share sheet on a phone
- [ ] Dashboard tabs work with the keyboard (arrow keys); cancel registration needs a second click
- [ ] Profile name and avatar update; wrong file type and >5 MB files are rejected
- [ ] Password change works

## Organizer features
- [ ] Attendee account can upgrade to organizer
- [ ] Draft saves with only the basics; publish with empty description/image shows field errors
- [ ] Publish an event; it appears on Discover and the homepage
- [ ] Online event hides venue fields and requires a join link to publish
- [ ] Edit a published event and save changes; slug/URL stays the same
- [ ] Unpublish hides it from Discover; Publish brings it back
- [ ] Cancel event shows the cancelled notice to a registered attendee
- [ ] Delete removes the event and its registrations
- [ ] Attendees list shows the second account; CSV downloads and opens correctly
- [ ] Organizer A cannot edit organizer B's event (`create-event.html?id=` of another event shows "not found")

## Security (use a second browser profile)
- [ ] Logged-out user cannot see draft or cancelled events in Discover
- [ ] In the console, `supabase.from('profiles').select()` as an attendee returns only your own row
- [ ] Attempting to update your own `role` is rejected
- [ ] Contact form stores a row in `contact_messages`, and the table can't be read with the anon key

## Pages and layout
- [ ] About and Contact load; contact validation, success message and 30-second throttle work
- [ ] No horizontal scrolling at 360px width; mobile menu opens and closes
- [ ] Every nav and footer link goes to a real page
- [ ] Tab through each page: focus outlines are visible

## Deployment
- [ ] `npm run build` succeeds with env vars set and fails without them
- [ ] Cloudflare deployment loads; `/login`, `/event?slug=...` work with clean URLs
- [ ] Supabase Site URL and Redirect URLs include the production address
- [ ] No CSP warnings in the console, then enforce the CSP header

## Payments, email and spam protection (needs deployed site or `npm run dev:full`)
- [ ] `npm test` passes
- [ ] Contact form shows the Turnstile widget; sending without it is blocked; a normal send creates a row in `contact_messages`
- [ ] A direct insert into `contact_messages` with the browser key is rejected
- [ ] Paid event (KES) shows "Pay ... and register"; free events still register instantly
- [ ] With Paystack test keys: pay by test card, return to the confirmation page, and see yourself registered
- [ ] The order shows `paid` in the `orders` table; the organizer dashboard shows the ticket sales total
- [ ] Closing the payment page before returning still registers you (webhook), once the webhook URL is set
- [ ] Trying to register for a paid event with a direct database insert is rejected
- [ ] Cancelling a paid registration then buying again does not charge twice
- [ ] Organizer cancels a published event: attendees receive one email each; with email unset, the event still cancels and the organizer sees the warning
- [ ] The organizer form refuses a paid event in a non-KES currency
