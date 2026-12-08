// POST /api/cancel-event  { event_id }   (Authorization: Bearer <user session token>)
// Cancels the organizer's own event and emails everyone who is registered.
import { json, fail, readJson, missingEnv, getUser, db, sendEmails, escapeHTML, siteUrl, UUID_RE } from "../_lib/shared.js";

const when = (iso) => new Intl.DateTimeFormat("en-KE", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(iso));

function buildEmail(ev, link, paid) {
  const refund = paid ? `If you paid for a ticket, please contact the organizer about a refund${ev.contact_email ? ` at ${ev.contact_email}` : ""}.` : "";
  const text = `Hello,\n\nThe event "${ev.title}" (${when(ev.start_datetime)} East Africa Time) has been cancelled by the organizer.\n\n${refund}\n\nDetails: ${link}\n\nEvents Connect`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;line-height:1.5;color:#14162e"><h2 style="margin:0 0 12px">Event cancelled</h2>
<p>The event <strong>${escapeHTML(ev.title)}</strong> (${escapeHTML(when(ev.start_datetime))}, East Africa Time) has been cancelled by the organizer.</p>
${refund ? `<p>${escapeHTML(refund)}</p>` : ""}<p><a href="${escapeHTML(link)}">View the event page</a></p><p style="color:#4b4f6b">Events Connect</p></div>`;
  return { subject: `Cancelled: ${ev.title}`.slice(0, 150), text, html };
}

export async function onRequestPost({ request, env }) {
  if (missingEnv(env, ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_PUBLISHABLE_KEY"]).length) return fail(503, "Server isn't configured.");
  const user = await getUser(env, request);
  if (!user) return fail(401, "Please log in again.");
  const body = await readJson(request);
  if (!body || !UUID_RE.test(body.event_id || "")) return fail(400, "Invalid request.");

  try {
    const rows = await db(env, "GET", `events?id=eq.${body.event_id}&select=id,title,slug,organizer_id,status,start_datetime,price,contact_email`);
    const ev = rows && rows[0];
    if (!ev || ev.organizer_id !== user.id) return fail(404, "Event not found.");
    const emailReady = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
    if (ev.status === "cancelled") return json({ ok: true, already: true, recipients: 0, sent: 0, failed: 0, configured: emailReady });
    if (ev.status !== "published") return fail(409, "Only published events can be cancelled.");

    await db(env, "PATCH", `events?id=eq.${ev.id}&organizer_id=eq.${user.id}`, { status: "cancelled" }, "return=minimal");

    const regs = await db(env, "GET", `event_registrations?event_id=eq.${ev.id}&registration_status=eq.registered&select=profiles(email)`);
    const emails = [...new Set((regs || []).map((r) => r.profiles && r.profiles.email).filter(Boolean))];
    const link = `${siteUrl(env, request)}/event.html?slug=${encodeURIComponent(ev.slug)}`;
    const mail = buildEmail(ev, link, Number(ev.price) > 0);
    const result = emails.length ? await sendEmails(env, emails.map((to) => ({ to, ...mail }))) : { configured: emailReady, sent: 0, failed: 0 };
    return json({ ok: true, recipients: emails.length, ...result });
  } catch {
    return fail(500, "Couldn't cancel the event. Please try again.");
  }
}
