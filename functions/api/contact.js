// POST /api/contact  { name, email, subject, message, token, website }
// Checks Cloudflare Turnstile, validates server-side, then stores the message.
import { json, fail, readJson, missingEnv, verifyTurnstile, db, EMAIL_RE } from "../_lib/shared.js";

const str = (v) => (typeof v === "string" ? v.trim() : "");

export async function onRequestPost({ request, env }) {
  if (missingEnv(env, ["TURNSTILE_SECRET_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]).length) return fail(503, "The contact form isn't configured yet.");
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid request.");
  if (str(body.website)) return json({ ok: true });  // honeypot: pretend success to bots

  const m = { name: str(body.name), email: str(body.email), subject: str(body.subject), message: str(body.message) };
  if (m.name.length < 2 || m.name.length > 100) return fail(422, "Enter your name (2 to 100 characters).");
  if (!EMAIL_RE.test(m.email) || m.email.length > 254) return fail(422, "Enter a valid email address.");
  if (m.subject.length < 3 || m.subject.length > 150) return fail(422, "Enter a subject (3 to 150 characters).");
  if (m.message.length < 10 || m.message.length > 5000) return fail(422, "Write a message of 10 to 5,000 characters.");

  if (!(await verifyTurnstile(env, body.token, request.headers.get("CF-Connecting-IP")))) return fail(400, "The spam check failed. Refresh the page and try again.");
  try { await db(env, "POST", "contact_messages", m, "return=minimal"); }
  catch { return fail(500, "Couldn't save your message. Please try again."); }
  return json({ ok: true });
}
