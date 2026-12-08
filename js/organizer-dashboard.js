// Organizer dashboard: manage events, publish state and attendees.
import { $, escapeHTML } from "./utils.js";
import { requireAuth } from "./auth.js";
import { toast, renderIcons } from "./ui.js";
import { eventUrl, formatDateTime, placeLabel, safeUrl, stateHTML } from "./events.js";
import { apiPost } from "./api.js";
import { getRole, isOrganizerRole, listMyEvents, listAttendees, listPaidOrders, setStatus, deleteEvent, confirmTwice, toCSV } from "./organizer.js";

const session = await requireAuth();
let events = [], regs = [], orders = [];
const open = new Set();
const ended = (ev) => new Date(ev.end_datetime) < new Date();
const active = (id) => regs.filter((r) => r.event_id === id && r.registration_status === "registered");
const badge = (t, k = "") => `<span class="badge ${k}">${escapeHTML(t)}</span>`;

function cancelMessage(r) {
  if (r.already) return "This event was already cancelled.";
  if (!r.recipients) return "Event cancelled. No one was registered.";
  if (!r.configured) return `Event cancelled. Email isn't configured, so ${r.recipients} attendee(s) were not emailed.`;
  if (r.failed) return `Event cancelled. ${r.sent} attendee(s) emailed, ${r.failed} could not be reached.`;
  return `Event cancelled and ${r.sent} attendee(s) emailed.`;
}
function revenueText() {
  const totals = {};
  orders.forEach((o) => { totals[o.currency] = (totals[o.currency] || 0) + Number(o.amount); });
  const parts = Object.entries(totals).map(([c, n]) => `${c} ${n.toLocaleString("en-KE")}`);
  return parts.length ? parts.join(" + ") : "None yet";
}

function statusBadge(ev) {
  if (ev.status === "cancelled") return badge("Cancelled", "badge--danger");
  if (ev.status === "draft") return badge("Draft");
  return ended(ev) ? badge("Ended") : badge("Published", "badge--ok");
}

function attendeesPanel(ev) {
  const rows = regs.filter((r) => r.event_id === ev.id);
  const body = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Registered</th></tr></thead><tbody>${rows.map((r) =>
    `<tr><td>${escapeHTML((r.profiles && r.profiles.full_name) || "Not set")}</td><td>${escapeHTML((r.profiles && r.profiles.email) || "")}</td><td>${escapeHTML(r.registration_status)}</td><td>${escapeHTML(formatDateTime(r.created_at))}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="muted">No one has registered yet.</p>';
  return `<div class="attendees"><div class="attendees__bar"><strong>${active(ev.id).length} registered</strong>${rows.length ? `<button class="btn btn--ghost" type="button" data-action="csv" data-id="${ev.id}">Download CSV</button>` : ""}</div>${body}</div>`;
}

function row(ev) {
  const img = safeUrl(ev.cover_image_url);
  const n = active(ev.id).length;
  const btn = (a, label) => `<button class="btn btn--ghost" type="button" data-action="${a}" data-id="${ev.id}" data-label="${label}">${label}</button>`;
  const actions = [
    `<a class="btn btn--ghost" href="create-event.html?id=${ev.id}">Edit</a>`,
    `<a class="btn btn--ghost" href="${eventUrl(ev)}">View</a>`,
    btn("attendees", `Attendees (${n})`),
    ev.status === "draft" ? btn("publish", "Publish") : "",
    ev.status === "published" ? btn("unpublish", "Unpublish") + btn("cancel-event", "Cancel event") : "",
    btn("delete", "Delete"),
  ].join("");
  return `<li class="row row--organizer" data-row="${ev.id}">
    <a class="row__media" href="${eventUrl(ev)}" tabindex="-1" aria-hidden="true">${img ? `<img src="${escapeHTML(img)}" alt="" loading="lazy">` : ""}</a>
    <div class="row__body"><h3>${escapeHTML(ev.title)}</h3><p class="muted">${escapeHTML(formatDateTime(ev.start_datetime))}</p><p class="muted">${escapeHTML(placeLabel(ev))}</p>${statusBadge(ev)}</div>
    <div class="row__actions">${actions}</div>${open.has(ev.id) ? attendeesPanel(ev) : ""}</li>`;
}

function render() {
  $("#stat-events").textContent = events.length;
  $("#stat-published").textContent = events.filter((e) => e.status === "published" && !ended(e)).length;
  $("#stat-revenue").textContent = revenueText();
  $("#stat-regs").textContent = regs.filter((r) => r.registration_status === "registered").length;
  $("#event-list").innerHTML = events.length ? `<ul class="rows">${events.map(row).join("")}</ul>`
    : stateHTML({ icon: "calendar-plus", title: "No events yet", text: "Create your first event. Save it as a draft or publish it right away.", actionLabel: "Create an event", actionHref: "create-event.html" }).replace("state state--wide", "state");
  renderIcons();
}

function download(ev) {
  const rows = [["Name", "Email", "Status", "Registered at"], ...regs.filter((r) => r.event_id === ev.id).map((r) =>
    [(r.profiles && r.profiles.full_name) || "", (r.profiles && r.profiles.email) || "", r.registration_status, r.created_at])];
  const url = URL.createObjectURL(new Blob([toCSV(rows)], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${ev.slug}-attendees.csv` });
  document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

async function onAction(btn) {
  const { action, id } = btn.dataset, uid = session.user.id, ev = events.find((e) => e.id === id);
  if (!ev) return;
  if (action === "attendees") { open.has(id) ? open.delete(id) : open.add(id); return render(); }
  if (action === "csv") return download(ev);
  if ((action === "cancel-event" || action === "delete") && !confirmTwice(btn)) return;
  btn.disabled = true;
  try {
    if (action === "publish") { await setStatus(id, uid, "published"); ev.status = "published"; toast("Event published.", "success"); }
    if (action === "unpublish") { await setStatus(id, uid, "draft"); ev.status = "draft"; toast("Event unpublished.", "success"); }
    if (action === "cancel-event") {
      const r = await apiPost("/api/cancel-event", { event_id: id });
      ev.status = "cancelled";
      toast(cancelMessage(r), r.failed || (r.recipients && !r.configured) ? "error" : "success");
    }
    if (action === "delete") { await deleteEvent(id, uid); events = events.filter((e) => e.id !== id); regs = regs.filter((r) => r.event_id !== id); toast("Event deleted.", "success"); }
    render();
  } catch (err) {
    btn.disabled = false;
    toast(err.code === "23514" ? "This event is missing details needed to publish. Edit it and complete them." : err.name === "ApiError" ? err.message : "That didn't work. Please try again.", "error");
  }
}

async function boot() {
  const role = await getRole(session.user.id);
  if (!isOrganizerRole(role)) {
    $("#org-wrap").hidden = true; $("#gate").hidden = false; return;
  }
  const notice = new URLSearchParams(location.search).get("notice");
  if (notice) { toast(notice === "updated" ? "Changes saved." : "Draft saved.", "success"); history.replaceState(null, "", location.pathname); }
  try {
    events = await listMyEvents(session.user.id);
    regs = await listAttendees(events.map((e) => e.id));
    orders = await listPaidOrders(events.map((e) => e.id)).catch(() => []);
  } catch {
    $("#event-list").innerHTML = stateHTML({ icon: "wifi-off", title: "Couldn't load your events", text: "Check your connection and refresh the page." });
    return renderIcons();
  }
  render();
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-action]"); if (b) onAction(b); });
}
if (session) await boot();
