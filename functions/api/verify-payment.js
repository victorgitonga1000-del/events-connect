// POST /api/verify-payment  { reference }   (Authorization: Bearer <user session token>)
// Called by the payment-complete page; confirms the payment with Paystack and registers the buyer.
import { json, fail, readJson, missingEnv, getUser, finalizeOrder } from "../_lib/shared.js";

export async function onRequestPost({ request, env }) {
  if (missingEnv(env, ["PAYSTACK_SECRET_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_PUBLISHABLE_KEY"]).length) return fail(503, "Payments aren't configured yet.");
  const user = await getUser(env, request);
  if (!user) return fail(401, "Please log in again.");
  const body = await readJson(request);
  if (!body || !/^ec_[a-f0-9]{32}$/.test(body.reference || "")) return fail(400, "Invalid payment reference.");
  try {
    const r = await finalizeOrder(env, body.reference, user.id);
    if (r.ok) return json({ ok: true, status: "paid", event: r.event });
    if (r.pending) return json({ ok: false, status: "pending" }, 202);
    return fail(r.status, r.error);
  } catch {
    return fail(500, "Couldn't confirm the payment. Please try again.");
  }
}
