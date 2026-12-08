// Shared helpers for Cloudflare Pages Functions. Secrets live in environment variables, never in browser code.

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export const fail = (status, error) => json({ error }, status);

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const escapeHTML = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const siteUrl = (env, request) => (env.SITE_URL || new URL(request.url).origin).replace(/\/+$/, "");
export const missingEnv = (env, names) => names.filter((n) => !env[n]);

export async function readJson(request) {
  if (Number(request.headers.get("content-length") || 0) > 20000) return null;
  try { const text = await request.text(); return text.length > 20000 ? null : JSON.parse(text); } catch { return null; }
}

// ---------- Supabase with the service role (server only) ----------
export async function db(env, method, path, body, prefer) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;  // legacy JWT keys also need the bearer header
  if (prefer) headers.prefer = prefer;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
  if (!res.ok) throw Object.assign(new Error((data && data.message) || `Database error ${res.status}`), { status: res.status, code: data && data.code });
  return data;
}

/** Validates the caller's Supabase session token. Returns { id, email } or null. */
export async function getUser(env, request) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const u = await res.json();
    return u && u.id ? { id: u.id, email: u.email || "" } : null;
  } catch { return null; }
}

// ---------- Cloudflare Turnstile ----------
export async function verifyTurnstile(env, token, ip) {
  if (!token || typeof token !== "string") return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET_KEY);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const data = await res.json();
    return data.success === true;
  } catch { return false; }
}

// ---------- Email (Resend batch API: up to 100 messages per request, one recipient each) ----------
export async function sendEmails(env, messages) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return { configured: false, sent: 0, failed: messages.length };
  let sent = 0, failed = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({ from: env.EMAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text }));
    try {
      const res = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" }, body: JSON.stringify(chunk) });
      if (res.ok) sent += chunk.length; else failed += chunk.length;
    } catch { failed += chunk.length; }
  }
  return { configured: true, sent, failed };
}

// ---------- Paystack ----------
export async function paystack(env, method, path, body) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    method, headers: { authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.json().catch(() => ({ status: false }));
}

/** HMAC-SHA512 of the raw body, compared in constant time. */
export async function verifySignature(secret, rawBody, signature) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const hex = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(rawBody)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!signature || signature.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

const PENDING = ["pending", "ongoing", "processing", "queued"];

/**
 * Confirms a payment with Paystack and registers the buyer. Safe to call repeatedly (webhook and
 * the return page may both call it). Amount and currency always come from our own order record.
 */
export async function finalizeOrder(env, reference, userId) {
  const ref = encodeURIComponent(reference);
  const rows = await db(env, "GET", `orders?reference=eq.${ref}&select=*`);
  const order = rows && rows[0];
  if (!order || (userId && order.user_id !== userId)) return { ok: false, status: 404, error: "Order not found." };

  if (order.status !== "paid") {
    const v = await paystack(env, "GET", `/transaction/verify/${ref}`);
    const d = v && v.data;
    if (!v.status || !d) return { ok: false, status: 202, pending: true };
    if (PENDING.includes(d.status)) return { ok: false, status: 202, pending: true };
    if (d.status !== "success") {
      if (d.status === "failed") await db(env, "PATCH", `orders?reference=eq.${ref}&status=eq.pending`, { status: "failed" }, "return=minimal");
      return { ok: false, status: 402, error: "The payment was not completed." };
    }
    if (d.amount !== Math.round(Number(order.amount) * 100) || d.currency !== order.currency) return { ok: false, status: 409, error: "Payment amount did not match the order." };
    await db(env, "PATCH", `orders?reference=eq.${ref}&status=eq.pending`, { status: "paid", paid_at: new Date().toISOString() }, "return=minimal");
  }

  if (order.event_id && order.user_id) {
    await db(env, "POST", "event_registrations?on_conflict=event_id,user_id", { event_id: order.event_id, user_id: order.user_id, registration_status: "registered" }, "resolution=merge-duplicates,return=minimal");
  }
  return { ok: true, status: 200, order, event: { title: order.event_title, slug: await slugFor(env, order.event_id) } };
}
async function slugFor(env, eventId) {
  if (!eventId) return null;
  const r = await db(env, "GET", `events?id=eq.${eventId}&select=slug`);
  return r && r[0] ? r[0].slug : null;
}
