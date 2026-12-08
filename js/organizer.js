// Organizer data access, validation and helpers. RLS ensures organizers only touch their own events.
import { supabase } from "./supabase.js";

const EVENT_COLUMNS = "id,organizer_id,title,slug,description,category,cover_image_url,start_datetime,end_datetime,venue,city,event_type,online_url,price,currency,contact_email,contact_phone,status";
const LIST_COLUMNS = "id,title,slug,cover_image_url,start_datetime,end_datetime,venue,city,event_type,status,price,currency,category";
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const URL_RE = /^https?:\/\/\S+$/i;

export async function getRole(uid) {
  const { data } = await supabase.from("profiles").select("role").eq("id", uid).single();
  return data ? data.role : null;
}
export const isOrganizerRole = (r) => r === "organizer" || r === "admin";

export async function loadMyEvent(id, uid) {
  const { data, error } = await supabase.from("events").select(EVENT_COLUMNS).eq("id", id).eq("organizer_id", uid).maybeSingle();
  if (error) throw error;
  return data;
}
export async function listMyEvents(uid) {
  const { data, error } = await supabase.from("events").select(LIST_COLUMNS).eq("organizer_id", uid).order("start_datetime", { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function listAttendees(eventIds) {
  if (!eventIds.length) return [];
  const { data, error } = await supabase.from("event_registrations")
    .select("id,event_id,registration_status,created_at,profiles(full_name,email)").in("event_id", eventIds).order("created_at");
  if (error) throw error;
  return data || [];
}

export async function listPaidOrders(eventIds) {
  if (!eventIds.length) return [];
  const { data, error } = await supabase.from("orders").select("event_id,amount,currency").in("event_id", eventIds).eq("status", "paid");
  if (error) throw error;
  return data || [];
}

/** Turns validated form values into a database payload (no organizer_id: that can't be changed on update). */
export function toPayload(v, coverUrl, status) {
  const online = v.event_type === "online";
  return {
    title: v.title, description: v.description, category: v.category,
    cover_image_url: coverUrl || null,
    start_datetime: new Date(`${v.date}T${v.start}`).toISOString(),
    end_datetime: new Date(`${v.date}T${v.end}`).toISOString(),
    event_type: v.event_type,
    venue: online ? null : v.venue || null, city: online ? null : v.city || null,
    online_url: online ? v.online_url || null : null,
    price: Number(v.price || 0), currency: v.currency || "KES",
    contact_email: v.contact_email || null, contact_phone: v.contact_phone || null,
    status,
  };
}
export async function createEvent(payload, uid) {
  const { data, error } = await supabase.from("events").insert({ ...payload, organizer_id: uid }).select("id,slug").single();
  if (error) throw error;
  return data;
}
export async function updateEvent(id, uid, payload) {
  const { data, error } = await supabase.from("events").update(payload).eq("id", id).eq("organizer_id", uid).select("id,slug").single();
  if (error) throw error;
  return data;
}
export async function setStatus(id, uid, status) {
  const { error } = await supabase.from("events").update({ status }).eq("id", id).eq("organizer_id", uid).select("id").single();
  if (error) throw error;
}
export async function deleteEvent(id, uid) {
  const { error } = await supabase.from("events").delete().eq("id", id).eq("organizer_id", uid);
  if (error) throw error;
}

/** Returns { field: message }. Empty object means valid. Mirrors the database rules. */
export function validateEvent(v, { publish = false, requireFuture = false, hasCover = false } = {}) {
  const e = {};
  if (v.title.length < 3 || v.title.length > 150) e.title = "Enter a title (3 to 150 characters).";
  if (!v.category) e.category = "Choose a category.";
  if (v.description.length > 10000) e.description = "Keep the description under 10,000 characters.";
  if (publish && v.description.length < 20) e.description = "Describe the event in at least 20 characters.";
  if (!v.date) e.date = "Choose the event date.";
  if (!v.start) e.start = "Choose a start time.";
  if (!v.end) e.end = "Choose an end time.";
  if (v.date && v.start && v.end) {
    const s = new Date(`${v.date}T${v.start}`), en = new Date(`${v.date}T${v.end}`);
    if (en <= s) e.end = "The end time must be after the start time.";
    else if (requireFuture && en < new Date()) e.date = "Choose a date and time in the future.";
  }
  if (v.price === "" || Number(v.price) < 0 || Number.isNaN(Number(v.price))) e.price = "Enter a price of 0 or more.";
  if (Number(v.price) > 0 && v.currency !== "KES") e.currency = "Paid tickets support KES only for now.";
  if (v.event_type === "physical" && publish) {
    if (!v.venue) e.venue = "Enter the venue.";
    if (!v.city) e.city = "Enter the city.";
  }
  if (v.event_type === "online" && (publish || v.online_url) && !URL_RE.test(v.online_url)) e.online_url = "Enter a link starting with http:// or https://.";
  if (v.venue.length > 200) e.venue = "Keep the venue under 200 characters.";
  if (v.city.length > 100) e.city = "Keep the city under 100 characters.";
  if (publish && !hasCover) e.cover = "Add a cover image before publishing.";
  if (v.contact_email && !EMAIL_RE.test(v.contact_email)) e.contact_email = "Enter a valid email address.";
  if (v.contact_phone.length > 30) e.contact_phone = "Keep the phone number under 30 characters.";
  return e;
}

/** Two-step confirmation without browser dialogs. Returns true on the confirming click. */
export function confirmTwice(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.label = btn.dataset.label || btn.textContent;
  btn.dataset.armed = "1"; btn.textContent = "Click again to confirm";
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 4000);
  return false;
}

/** CSV with quotes escaped and spreadsheet-formula prefixes neutralised. */
export function toCSV(rows) {
  const cell = (x) => { let s = String(x ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
