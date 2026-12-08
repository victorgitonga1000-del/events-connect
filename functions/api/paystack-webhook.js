// POST /api/paystack-webhook  (set this URL in the Paystack dashboard)
// Verifies Paystack's signature, then confirms the payment independently before registering the buyer.
import { json, fail, missingEnv, verifySignature, finalizeOrder } from "../_lib/shared.js";

export async function onRequestPost({ request, env }) {
  if (missingEnv(env, ["PAYSTACK_SECRET_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]).length) return fail(503, "Not configured.");
  const raw = await request.text();
  if (!(await verifySignature(env.PAYSTACK_SECRET_KEY, raw, request.headers.get("x-paystack-signature")))) return fail(401, "Invalid signature.");

  let event;
  try { event = JSON.parse(raw); } catch { return fail(400, "Invalid body."); }
  const ref = event && event.data && event.data.reference;
  if (event.event === "charge.success" && typeof ref === "string" && /^ec_[a-f0-9]{32}$/.test(ref)) {
    try { await finalizeOrder(env, ref); }
    catch { return fail(500, "Temporary error."); }  // non-200 makes Paystack retry
  }
  return json({ received: true });
}
