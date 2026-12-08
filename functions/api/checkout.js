// POST /api/checkout  { event_id }   (Authorization: Bearer <user session token>)
// Creates a pending order for a paid event and returns the Paystack checkout URL.
// The amount always comes from the database, never from the browser.
import { json, fail, readJson, missingEnv, getUser, db, paystack, finalizeOrder, siteUrl, UUID_RE } from "../_lib/shared.js";

export async function onRequestPost({ request, env }) {
  if (missingEnv(env, ["PAYSTACK_SECRET_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_PUBLISHABLE_KEY"]).length) return fail(503, "Payments aren't configured yet.");
  const user = await getUser(env, request);
  if (!user) return fail(401, "Please log in again.");
  if (!user.email) return fail(400, "Your account needs an email address to pay.");
  const body = await readJson(request);
  if (!body || !UUID_RE.test(body.event_id || "")) return fail(400, "Invalid request.");

  try {
    const rows = await db(env, "GET", `events?id=eq.${body.event_id}&select=id,title,slug,organizer_id,status,end_datetime,price,currency`);
    const ev = rows && rows[0];
    if (!ev || ev.status !== "published") return fail(404, "Event not found.");
    if (new Date(ev.end_datetime) < new Date()) return fail(409, "This event has ended.");
    const price = Number(ev.price);
    if (!(price > 0)) return fail(400, "This event is free. Register on the event page.");
    const allowed = (env.PAYSTACK_CURRENCIES || "KES").split(",").map((c) => c.trim().toUpperCase());
    if (!allowed.includes(ev.currency)) return fail(400, `Online payment isn't available in ${ev.currency}.`);
    if (ev.organizer_id === user.id) return fail(409, "You can't buy a ticket to your own event.");

    const reg = await db(env, "GET", `event_registrations?event_id=eq.${ev.id}&user_id=eq.${user.id}&select=registration_status`);
    if (reg && reg[0] && reg[0].registration_status === "registered") return fail(409, "You're already registered.");

    // Paid before and cancelled since? Restore the registration without charging again.
    const paid = await db(env, "GET", `orders?event_id=eq.${ev.id}&user_id=eq.${user.id}&status=eq.paid&select=reference&limit=1`);
    if (paid && paid[0]) {
      const r = await finalizeOrder(env, paid[0].reference, user.id);
      if (r.ok) return json({ ok: true, already_paid: true });
    }

    const reference = `ec_${crypto.randomUUID().replace(/-/g, "")}`;
    await db(env, "POST", "orders", { reference, event_id: ev.id, event_title: ev.title, user_id: user.id, user_email: user.email, amount: price, currency: ev.currency }, "return=minimal");

    const init = await paystack(env, "POST", "/transaction/initialize", {
      email: user.email, amount: Math.round(price * 100), currency: ev.currency, reference,
      callback_url: `${siteUrl(env, request)}/payment-complete.html`,
      metadata: { event_id: ev.id, user_id: user.id, event_title: ev.title },
    });
    if (!init.status || !init.data || !init.data.authorization_url) {
      await db(env, "PATCH", `orders?reference=eq.${reference}`, { status: "failed" }, "return=minimal");
      return fail(502, "Couldn't start the payment. Please try again.");
    }
    return json({ ok: true, authorization_url: init.data.authorization_url, reference });
  } catch {
    return fail(500, "Couldn't start the payment. Please try again.");
  }
}
