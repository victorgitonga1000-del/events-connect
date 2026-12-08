// Create and edit events (create-event.html, or create-event.html?id=<event id> to edit).
import { $, $$ } from "./utils.js";
import { supabase } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { toast, renderIcons } from "./ui.js";
import { CATEGORIES, safeUrl } from "./events.js";
import { validateImage, previewImage, uploadImage } from "./uploads.js";
import { getRole, isOrganizerRole, loadMyEvent, createEvent, updateEvent, validateEvent, toPayload } from "./organizer.js";

const session = await requireAuth();
const form = $("#event-form");
let existing = null, coverFile = null;
const editId = new URLSearchParams(location.search).get("id");
const pad = (n) => String(n).padStart(2, "0");

function showErrors(errors) {
  $$("[data-error-for]").forEach((el) => { el.textContent = errors[el.dataset.errorFor] || ""; });
  $$("[aria-invalid]", form).forEach((el) => el.setAttribute("aria-invalid", "false"));
  const names = Object.keys(errors);
  names.forEach((n) => { const el = form.elements[n]; if (el && el.setAttribute) el.setAttribute("aria-invalid", "true"); });
  if (names.length) { const first = form.elements[names[0]] || $("#cover"); first.focus(); }
}

function syncType() {
  const online = form.event_type.value === "online";
  $("#physical-fields").hidden = online;
  $("#online-fields").hidden = !online;
}

function fill(ev) {
  const s = new Date(ev.start_datetime), e = new Date(ev.end_datetime);
  Object.entries({
    title: ev.title, description: ev.description, category: ev.category, venue: ev.venue || "", city: ev.city || "", online_url: ev.online_url || "",
    price: ev.price, currency: ev.currency, contact_email: ev.contact_email || "", contact_phone: ev.contact_phone || "",
    date: `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`, start: `${pad(s.getHours())}:${pad(s.getMinutes())}`, end: `${pad(e.getHours())}:${pad(e.getMinutes())}`,
  }).forEach(([k, v]) => { form.elements[k].value = v; });
  form.event_type.value = ev.event_type;
  const url = safeUrl(ev.cover_image_url);
  if (url) { $("#cover-preview").src = url; $("#cover-preview").hidden = false; }
  syncType();
}

function collect() {
  const raw = Object.fromEntries(new FormData(form));
  const v = {};
  ["title", "description", "category", "date", "start", "end", "event_type", "venue", "city", "online_url", "price", "currency", "contact_email", "contact_phone"]
    .forEach((k) => { v[k] = String(raw[k] ?? "").trim(); });
  return v;
}

async function submit(target) {
  const status = target === "keep" ? existing.status : target;
  const v = collect();
  const hasCover = Boolean(coverFile || (existing && existing.cover_image_url));
  const errors = validateEvent(v, { publish: status === "published", requireFuture: target === "published", hasCover });
  if (coverFile) { const p = validateImage(coverFile); if (p) errors.cover = p; }
  showErrors(errors);
  if (Object.keys(errors).length) return toast("Fix the highlighted fields and try again.", "error");

  const buttons = $$(".actions button");
  buttons.forEach((b) => (b.disabled = true));
  $("#form-status").textContent = coverFile ? "Uploading image…" : "Saving…";
  try {
    const coverUrl = coverFile ? await uploadImage(coverFile, session.user.id, "events") : existing && existing.cover_image_url;
    const payload = toPayload(v, coverUrl, status);
    const saved = existing ? await updateEvent(existing.id, session.user.id, payload) : await createEvent(payload, session.user.id);
    if (status === "published") { toast("Event published.", "success"); setTimeout(() => (location.href = `event.html?slug=${encodeURIComponent(saved.slug)}`), 600); }
    else { location.href = `organizer-dashboard.html?notice=${existing ? "updated" : "draft"}`; }
  } catch (err) {
    const msg = /image|JPG|5 MB/.test(err.message || "") ? err.message
      : err.code === "23514" ? "Some details are missing or invalid for this event. Check the form and try again."
      : "Couldn't save the event. Check your connection and try again.";
    toast(msg, "error");
    $("#form-status").textContent = msg;
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function boot() {
  const categories = $("#category");
  CATEGORIES.forEach(([value, label]) => categories.add(new Option(label.replace("&amp;", "&"), value)));
  const role = await getRole(session.user.id);
  if (!isOrganizerRole(role)) {
    $("#form-wrap").hidden = true; $("#gate").hidden = false;
    $("#become-organizer").addEventListener("click", async (e) => {
      e.target.disabled = true;
      const { error } = await supabase.rpc("become_organizer");
      if (error) { e.target.disabled = false; return toast("Couldn't upgrade your account. Try again.", "error"); }
      location.reload();
    });
    return;
  }

  $("#date").min = new Date().toISOString().slice(0, 10);
  if (editId) {
    try { existing = await loadMyEvent(editId, session.user.id); } catch { /* handled below */ }
    if (!existing) { $("#form-wrap").hidden = true; $("#missing").hidden = false; return; }
    $("#page-title").textContent = "Edit event";
    fill(existing);
  }
  const published = existing && existing.status === "published", cancelled = existing && existing.status === "cancelled";
  $("#btn-draft").hidden = Boolean(published || cancelled);
  $("#btn-publish").hidden = Boolean(published || cancelled);
  $("#btn-save").hidden = !(published || cancelled);

  syncType();
  $$("input[name=event_type]").forEach((r) => r.addEventListener("change", syncType));
  $("#cover").addEventListener("change", (e) => {
    const f = e.target.files[0];
    const problem = f ? validateImage(f) : "";
    $('[data-error-for="cover"]').textContent = problem;
    if (!f || problem) { coverFile = null; return; }
    coverFile = f; previewImage(f, $("#cover-preview")); $("#cover-preview").hidden = false;
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  $("#btn-draft").addEventListener("click", () => submit("draft"));
  $("#btn-publish").addEventListener("click", () => submit("published"));
  $("#btn-save").addEventListener("click", () => submit("keep"));
  renderIcons();
}
if (session) await boot();
