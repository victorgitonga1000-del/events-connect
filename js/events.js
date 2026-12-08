// Event data access and shared event rendering.
import { supabase } from "./supabase.js";
import { escapeHTML, formatPrice } from "./utils.js";

export const CATEGORIES = [
  ["music", "Music & concerts", "music"], ["gospel", "Gospel & church", "church"], ["conference", "Conferences", "presentation"],
  ["networking", "Networking", "handshake"], ["wedding", "Weddings", "heart"], ["workshop", "Workshops", "wrench"],
  ["festival", "Festivals", "party-popper"], ["sports", "Sports", "trophy"], ["campus", "Campus", "graduation-cap"],
  ["community", "Community", "users"], ["other", "Other", "calendar"],
];
export const categoryLabel = (v) => (CATEGORIES.find((c) => c[0] === v) || [v, v])[1];

const COLUMNS = "id,organizer_id,title,slug,description,category,cover_image_url,start_datetime,end_datetime,venue,city,event_type,online_url,price,currency,contact_email,contact_phone,status,is_featured,created_at";
const cleanTerm = (s = "") => s.replace(/[,()%*\\"]/g, " ").trim();
const nowISO = () => new Date().toISOString();

export const safeUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : "");
export const eventUrl = (e) => `event.html?slug=${encodeURIComponent(e.slug)}`;

export function formatDateTime(iso) {
  return new Intl.DateTimeFormat("en-KE", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
export function formatTimeRange(startISO, endISO) {
  const t = { hour: "numeric", minute: "2-digit" };
  const day = new Intl.DateTimeFormat("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(startISO));
  const a = new Intl.DateTimeFormat("en-KE", t).format(new Date(startISO));
  const b = new Intl.DateTimeFormat("en-KE", t).format(new Date(endISO));
  return { day, time: `${a} to ${b}` };
}
export const placeLabel = (e) => (e.event_type === "online" ? "Online event" : [e.venue, e.city].filter(Boolean).join(", "));

function dateLimit(key) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (key === "today") d.setDate(d.getDate() + 1);
  else if (key === "week") d.setDate(d.getDate() + 7);
  else if (key === "month") d.setMonth(d.getMonth() + 1);
  else return null;
  return d.toISOString();
}

async function attachOrganizers(events) {
  const ids = [...new Set(events.map((e) => e.organizer_id))];
  if (!ids.length) return events;
  const { data } = await supabase.from("organizer_public").select("id,full_name").in("id", ids);
  const names = Object.fromEntries((data || []).map((o) => [o.id, o.full_name]));
  events.forEach((e) => (e.organizer_name = names[e.organizer_id] || "Organizer"));
  return events;
}

/** Published, not-yet-finished events with optional filters. Returns { events, total }. */
export async function fetchEvents({ q = "", location = "", category = "", date = "", price = "", type = "", sort = "upcoming", featured = false, city = "", limit = 12, offset = 0 } = {}) {
  let query = supabase.from("events").select(COLUMNS, { count: "exact" }).eq("status", "published").gte("end_datetime", nowISO());
  const term = cleanTerm(q), place = cleanTerm(location);
  if (term) query = query.ilike("title", `%${term}%`);
  if (place) query = query.or(`city.ilike.%${place}%,venue.ilike.%${place}%`);
  if (city) query = query.eq("city", city);
  if (category) query = query.eq("category", category);
  if (featured) query = query.eq("is_featured", true);
  if (type === "physical" || type === "online") query = query.eq("event_type", type);
  if (price === "free") query = query.eq("price", 0);
  if (price === "paid") query = query.gt("price", 0);
  const limitISO = dateLimit(date);
  if (limitISO) query = query.lt("start_datetime", limitISO);
  query = sort === "newest" ? query.order("created_at", { ascending: false }) : query.order("start_datetime", { ascending: true });
  const { data, error, count } = await query.range(offset, offset + limit - 1);
  if (error) throw error;
  return { events: await attachOrganizers(data || []), total: count || 0 };
}

export async function fetchCities() {
  const { data, error } = await supabase.from("events").select("city").eq("status", "published").gte("end_datetime", nowISO()).not("city", "is", null).limit(300);
  if (error) throw error;
  const tally = {};
  (data || []).forEach((r) => (tally[r.city] = (tally[r.city] || 0) + 1));
  return Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

export async function getEventBySlug(slug) {
  const { data, error } = await supabase.from("events").select(COLUMNS).eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data;
}
export async function getOrganizer(id) {
  const { data } = await supabase.from("organizer_public").select("id,full_name,avatar_url").eq("id", id).maybeSingle();
  return data;
}
export async function getAttendeeCount(eventId) {
  const { data } = await supabase.rpc("get_attendee_count", { p_event_id: eventId });
  return data || 0;
}
export async function getRelated(event, limit = 3) {
  const { data } = await supabase.from("events").select(COLUMNS).eq("status", "published").eq("category", event.category)
    .neq("id", event.id).gte("end_datetime", nowISO()).order("start_datetime").limit(limit);
  return attachOrganizers(data || []);
}

// ---------- rendering ----------
export function renderEventCard(e) {
  const img = safeUrl(e.cover_image_url);
  const media = img ? `<img class="event-card__img" src="${escapeHTML(img)}" alt="" loading="lazy">` : `<div class="event-card__img event-card__img--empty"></div>`;
  return `<article class="event-card">
    <a class="event-card__media" href="${eventUrl(e)}" tabindex="-1" aria-hidden="true">${media}</a>
    <div class="event-card__body">
      <span class="badge">${escapeHTML(categoryLabel(e.category))}</span>
      <h3><a href="${eventUrl(e)}">${escapeHTML(e.title)}</a></h3>
      <p class="event-card__meta"><i data-lucide="calendar" aria-hidden="true"></i>${escapeHTML(formatDateTime(e.start_datetime))}</p>
      <p class="event-card__meta"><i data-lucide="${e.event_type === "online" ? "globe" : "map-pin"}" aria-hidden="true"></i>${escapeHTML(placeLabel(e))}</p>
      <p class="event-card__meta"><i data-lucide="ticket" aria-hidden="true"></i><strong>${escapeHTML(formatPrice(e.price, e.currency))}</strong></p>
      <p class="event-card__meta">By ${escapeHTML(e.organizer_name || "Organizer")}</p>
      <a class="btn btn--ghost event-card__cta" href="${eventUrl(e)}">View details</a>
    </div></article>`;
}

export function stateHTML({ icon = "calendar-x", title, text = "", actionLabel = "", actionId = "", actionHref = "" }) {
  const action = actionHref ? `<a class="btn btn--primary" href="${actionHref}">${escapeHTML(actionLabel)}</a>`
    : actionId ? `<button class="btn btn--primary" type="button" id="${actionId}">${escapeHTML(actionLabel)}</button>` : "";
  return `<div class="state state--wide"><i data-lucide="${icon}" aria-hidden="true"></i><h3>${escapeHTML(title)}</h3><p>${escapeHTML(text)}</p>${action}</div>`;
}
export const skeletons = (n = 3) => Array.from({ length: n }, () => '<div class="event-card skeleton" aria-hidden="true"><div class="event-card__img"></div><div class="event-card__body"><span></span><span></span><span></span></div></div>').join("");
