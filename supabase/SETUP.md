# Supabase setup
1. Create a project at supabase.com.
2. SQL Editor: run `schema.sql`, then `policies.sql`, then `storage.sql`, in that order.
3. Project Settings > API: copy the Project URL and the publishable (anon) key into `js/config.js`. Never use the service_role key in the browser.
4. Authentication > URL Configuration: set Site URL to your site (e.g. http://localhost:8788 locally, your Cloudflare URL in production) and add `<site>/reset-password.html` and `<site>/login.html` to Redirect URLs.
5. Authentication > Providers > Email: keep "Confirm email" on for production. Turn it off only for quick local testing.
6. To make yourself an admin: `update public.profiles set role = 'admin' where email = 'you@example.com';`
