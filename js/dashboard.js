// User dashboard: upcoming events, registrations, saved events and account settings.
import { $, $$, escapeHTML } from "./utils.js";
import { supabase } from "./supabase.js";
import { requireAuth, updatePassword, friendlyError } from "./auth.js";
import { toast, renderIcons } from "./ui.js";
import { eventUrl, formatDateTime, placeLabel, safeUrl, stateHTML } from "./events.js";
import { listMyRegistrations, cancelRegistration } from "./registrations.js";
import { listSaved, unsaveEvent } from "./saved-events.js";
import { validateImage, previewImage, uploadImage } from "./uploads.js";

const session = await requireAuth();
let profile = null, regs = [], saved = [], pendingAvatar = null;

const isUpcoming = (ev) => new Date(ev.end_datetime) >= new Date();
const byStart = (a, b) => new Date(a.events.start_datetime) - new Date(b.events.start_datetime);

function row(ev, badge, actions) {
  const img = safeUrl(ev.cover_image_url);
  return `<li class="row">
    <a class="row__media" href="${eventUrl(ev)}" tabindex="-1" aria-hidden="true">${img ? `<img src="${escapeHTML(img)}" alt="" loading="lazy">` : ""}</a>
    <div class="row__body"><h3><a href="${eventUrl(ev)}">${escapeHTML(ev.title)}</a></h3>
      <p class="muted">${escapeHTML(formatDateTime(ev.start_datetime))}</p><p class="muted">${escapeHTML(placeLabel(ev))}</p>${badge}</div>
    <div class="row__actions"><a class="btn btn--ghost" href="${eventUrl(ev)}">View</a>${actions}</div></li>`;
}
const badge = (text, kind = "") => `<span class="badge ${kind}">${escapeHTML(text)}</span>`;
const emptyState = (o) => stateHTML(o).replace("state state--wide", "state");
const list = (items) => `<ul class="rows">${items.join("")}</ul>`;

function regRow(r) {
  const ev = r.events, active = r.registration_status === "registered", upcoming = isUpcoming(ev);
  if (ev.status === "cancelled") return row(ev, badge("Event cancelled", "badge--danger"), "");
  if (!active) return row(ev, badge("You cancelled"), "");
  if (!upcoming) return row(ev, badge("Attended", "badge--ok"), "");
  return row(ev, badge("Registered", "badge--ok"), `<button class="btn btn--ghost" type="button" data-action="cancel-reg" data-id="${ev.id}" data-label="Cancel registration">Cancel registration</button>`);
}

function render() {
  const name = (profile && profile.full_name) || "there";
  $("#dash-title").textContent = `Hello, ${name}`;
  $("#dash-sub").textContent = profile ? `${profile.email} · ${profile.role}` : "";
  const av = $("#dash-avatar"), url = profile && safeUrl(profile.avatar_url);
  av.innerHTML = url ? `<img src="${escapeHTML(url)}" alt="">` : escapeHTML(name.charAt(0).toUpperCase());

  const active = regs.filter((r) => r.registration_status === "registered" && r.events.status === "published" && isUpcoming(r.events)).sort(byStart);
  const rest = regs.filter((r) => !active.includes(r));
  $("#stat-upcoming").textContent = active.length;
  $("#stat-saved").textContent = saved.length;
  $("#stat-past").textContent = regs.filter((r) => r.registration_status === "registered" && !isUpcoming(r.events)).length;

  $("#list-upcoming").innerHTML = active.length ? list(active.map(regRow))
    : emptyState({ icon: "calendar-clock", title: "No upcoming events", text: "Events you register for will show here.", actionLabel: "Discover events", actionHref: "discover.html" });
  $("#list-registrations").innerHTML = regs.length ? list([...active, ...rest].map(regRow))
    : emptyState({ icon: "ticket", title: "No registrations yet", text: "Register for an event and it will appear here.", actionLabel: "Discover events", actionHref: "discover.html" });
  $("#list-saved").innerHTML = saved.length
    ? list(saved.map((s) => row(s.events, s.events.status === "published" ? "" : badge("No longer available"), `<button class="btn btn--ghost" type="button" data-action="unsave" data-id="${s.events.id}" data-label="Remove">Remove</button>`)))
    : emptyState({ icon: "bookmark", title: "No saved events", text: "Use Save event on an event page to keep it here.", actionLabel: "Discover events", actionHref: "discover.html" });
  renderSettings();
  renderIcons();
}

function renderSettings() {
  if (!profile) return;
  $("#pf-name").value = profile.full_name || "";
  $("#pf-email").value = profile.email;
  const preview = $("#avatar-preview"), url = safeUrl(profile.avatar_url);
  if (url && !pendingAvatar) { preview.src = url; preview.hidden = false; }
  const box = $("#role-box");
  if (profile.role === "attendee") {
    box.innerHTML = '<p class="muted">Want to host your own events?</p><button class="btn btn--ghost" type="button" id="become-organizer">Become an organizer</button>';
  } else {
    box.innerHTML = '<p class="muted">You can host events.</p><p><a class="btn btn--primary" href="create-event.html">Create an event</a> <a class="btn btn--ghost" href="organizer-dashboard.html">Organizer dashboard</a></p>';
  }
}

// Two-step confirmation without browser dialogs.
function confirmed(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = "1"; btn.textContent = "Click again to confirm";
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 4000);
  return false;
}

async function onAction(btn) {
  const { action, id } = btn.dataset, uid = session.user.id;
  if (!confirmed(btn)) return;
  btn.disabled = true;
  try {
    if (action === "cancel-reg") {
      await cancelRegistration(id, uid);
      regs.forEach((r) => { if (r.events.id === id) r.registration_status = "cancelled"; });
      toast("Registration cancelled.", "success");
    } else if (action === "unsave") {
      await unsaveEvent(id, uid);
      saved = saved.filter((s) => s.events.id !== id);
      toast("Removed from saved events.", "success");
    }
    render();
  } catch { btn.disabled = false; toast("That didn't work. Please try again.", "error"); }
}

function setupTabs() {
  const tabs = $$('[role="tab"]');
  const show = (name) => {
    tabs.forEach((t) => { const on = t.dataset.tab === name; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(`#panel-${t.dataset.tab}`).hidden = !on; });
    history.replaceState(null, "", `#${name}`);
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => show(t.dataset.tab));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length]; next.focus(); show(next.dataset.tab);
    });
  });
  const start = location.hash.slice(1);
  show(tabs.some((t) => t.dataset.tab === start) ? start : "upcoming");
}

function setupSettings() {
  const file = $("#avatar-file");
  file.addEventListener("change", () => {
    const f = file.files[0];
    const problem = f ? validateImage(f) : "";
    $("#avatar-error").textContent = problem;
    if (!f || problem) { pendingAvatar = null; return; }
    pendingAvatar = f; previewImage(f, $("#avatar-preview")); $("#avatar-preview").hidden = false;
  });

  $("#profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#pf-name").value.trim(), btn = $("button[type=submit]", e.target);
    if (name.length < 2 || name.length > 120) { $("#pf-name-error").textContent = "Enter your name (2 to 120 characters)."; return; }
    $("#pf-name-error").textContent = "";
    btn.disabled = true;
    try {
      const update = { full_name: name };
      if (pendingAvatar) update.avatar_url = await uploadImage(pendingAvatar, session.user.id, "avatars");
      const { error } = await supabase.from("profiles").update(update).eq("id", session.user.id);
      if (error) throw error;
      Object.assign(profile, update); pendingAvatar = null; file.value = "";
      toast("Profile updated.", "success"); render();
    } catch (err) { toast(/image|JPG|5 MB/.test(err.message) ? err.message : "Couldn't save your profile. Try again.", "error"); }
    finally { btn.disabled = false; }
  });

  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("button[type=submit]", f), err = $("#pw-error");
    err.textContent = f.password.value.length < 8 ? "Use at least 8 characters." : f.password.value !== f.confirm.value ? "Passwords don't match." : "";
    if (err.textContent) return;
    btn.disabled = true;
    try { await updatePassword(f.password.value); f.reset(); toast("Password updated.", "success"); }
    catch (ex) { err.textContent = friendlyError(ex); }
    finally { btn.disabled = false; }
  });

  $("#role-box").addEventListener("click", async (e) => {
    if (e.target.id !== "become-organizer") return;
    e.target.disabled = true;
    const { error } = await supabase.rpc("become_organizer");
    if (error) { e.target.disabled = false; return toast("Couldn't upgrade your account. Try again.", "error"); }
    profile.role = "organizer"; toast("You're now an organizer.", "success"); render();
  });
}

async function boot() {
  const uid = session.user.id;
  const [p, r, s] = await Promise.allSettled([
    supabase.from("profiles").select("full_name,email,role,avatar_url").eq("id", uid).single(),
    listMyRegistrations(uid), listSaved(uid),
  ]);
  profile = p.status === "fulfilled" && !p.value.error ? p.value.data : null;
  regs = r.status === "fulfilled" ? r.value : [];
  saved = s.status === "fulfilled" ? s.value : [];
  setupTabs(); setupSettings(); render();
  if (!profile) toast("Couldn't load your profile. Check that schema.sql ran.", "error");
  if (r.status === "rejected" || s.status === "rejected") toast("Some of your events couldn't be loaded. Refresh to retry.", "error");
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-action]"); if (b) onAction(b); });
}
if (session) await boot();
