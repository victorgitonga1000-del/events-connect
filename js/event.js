// Event details page: one shareable URL per event (event.html?slug=...).
import { $ } from "./utils.js";
import { supabase, isConfigured } from "./supabase.js";
import { getSession } from "./auth.js";
import { toast, renderIcons } from "./ui.js";
import { getEventBySlug, getOrganizer, getAttendeeCount, getRelated, renderEventCard, stateHTML, categoryLabel, formatTimeRange, placeLabel, safeUrl } from "./events.js";
import { isSaved, saveEvent, unsaveEvent } from "./saved-events.js";
import { apiPost } from "./api.js";
import { getMyRegistration, registerForEvent, cancelRegistration } from "./registrations.js";
import { escapeHTML, formatPrice } from "./utils.js";

const root = $("#event-root");
const slug = new URLSearchParams(location.search).get("slug");

function showState(opts) { root.innerHTML = `<div class="container section">${stateHTML(opts)}</div>`; renderIcons(); }

async function share(event) {
  const url = `${location.origin}${location.pathname}?slug=${encodeURIComponent(event.slug)}`;
  if (navigator.share) {
    try { await navigator.share({ title: event.title, text: `${event.title} on Events Connect`, url }); return; }
    catch (err) { if (err.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(url); toast("Link copied.", "success"); }
  catch { toast("Couldn't copy the link. Copy it from the address bar.", "error"); }
}

async function initSave(event, session) {
  const btn = $("#save-btn");
  if (event.status !== "published") { btn.hidden = true; return; }
  if (!session) { btn.addEventListener("click", () => { location.href = `login.html?next=${encodeURIComponent("event.html?slug=" + event.slug)}`; }); return; }
  let saved = false;
  try { saved = await isSaved(event.id, session.user.id); } catch { /* show as unsaved */ }
  const paint = () => { btn.setAttribute("aria-pressed", String(saved)); btn.classList.toggle("is-saved", saved); $("span", btn).textContent = saved ? "Saved" : "Save event"; };
  paint();
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      if (saved) { await unsaveEvent(event.id, session.user.id); saved = false; toast("Removed from saved events.", "success"); }
      else { await saveEvent(event.id, session.user.id); saved = true; toast("Event saved.", "success"); }
      paint();
    } catch { toast("Couldn't update saved events. Try again.", "error"); }
    finally { btn.disabled = false; }
  });
}

async function init() {
  if (!isConfigured) return showState({ icon: "plug", title: "Connect Supabase", text: "Add your project URL and key to js/config.js." });
  if (!slug) return showState({ icon: "calendar-x", title: "No event selected", text: "Browse events to find one.", actionLabel: "Discover events", actionHref: "discover.html" });

  let event;
  try { event = await getEventBySlug(slug); }
  catch (err) { console.error("Event failed to load:", err); return showState({ icon: "wifi-off", title: "Couldn't load this event", text: "Check your connection and refresh the page." }); }
  if (!event) return showState({ icon: "calendar-x", title: "Event not found", text: "It may have been removed or isn't published.", actionLabel: "Discover events", actionHref: "discover.html" });

  const session = await getSession();
  const [organizer, attendees, related] = await Promise.all([getOrganizer(event.organizer_id), getAttendeeCount(event.id), getRelated(event)]);
  const isOwner = session && session.user.id === event.organizer_id;
  const ended = new Date(event.end_datetime) < new Date();
  const { day, time } = formatTimeRange(event.start_datetime, event.end_datetime);
  const img = safeUrl(event.cover_image_url);
  document.title = `${event.title} | Events Connect`;

  const banner = event.status === "cancelled" ? '<p class="notice notice--danger">This event has been cancelled.</p>'
    : event.status === "draft" ? '<p class="notice">Draft preview. Only you can see this page.</p>'
    : ended ? '<p class="notice">This event has ended.</p>' : "";
  const contact = [event.contact_email && `<a href="mailto:${escapeHTML(event.contact_email)}">${escapeHTML(event.contact_email)}</a>`,
    event.contact_phone && `<a href="tel:${escapeHTML(event.contact_phone.replace(/[^\d+]/g, ""))}">${escapeHTML(event.contact_phone)}</a>`].filter(Boolean).join(" · ");

  root.innerHTML = `
    <div class="event-hero">${img ? `<img src="${escapeHTML(img)}" alt="">` : ""}</div>
    <div class="container event-layout">
      <article class="event-main">
        ${banner}
        <span class="badge">${escapeHTML(categoryLabel(event.category))}</span>
        <h1 class="event-title">${escapeHTML(event.title)}</h1>
        <ul class="facts">
          <li><i data-lucide="calendar" aria-hidden="true"></i><span><strong>${escapeHTML(day)}</strong><br>${escapeHTML(time)}</span></li>
          <li><i data-lucide="${event.event_type === "online" ? "globe" : "map-pin"}" aria-hidden="true"></i><span><strong>${escapeHTML(placeLabel(event))}</strong>${event.event_type === "physical" ? "<br>In person" : "<br>Join from anywhere"}</span></li>
          <li><i data-lucide="ticket" aria-hidden="true"></i><span><strong>${escapeHTML(formatPrice(event.price, event.currency))}</strong>${Number(event.price) === 0 ? "<br>Free admission" : ""}</span></li>
        </ul>
        <h2>About this event</h2>
        <p class="event-description">${escapeHTML(event.description)}</p>
        <h2>Organizer</h2>
        <p><strong>${escapeHTML((organizer && organizer.full_name) || "Organizer")}</strong></p>
        ${contact ? `<p class="muted">${contact}</p>` : ""}
      </article>
      <aside class="booking" aria-label="Registration">
        <p class="booking__price">${escapeHTML(formatPrice(event.price, event.currency))}</p>
        <p class="muted" id="attendee-count"></p>
        <div id="rsvp-area"></div>
        <button class="btn btn--ghost booking__share" type="button" id="save-btn" aria-pressed="false"><i data-lucide="bookmark" aria-hidden="true"></i><span>Save event</span></button>
        <button class="btn btn--ghost booking__share" type="button" id="share-btn"><i data-lucide="share-2" aria-hidden="true"></i>Share event</button>
      </aside>
    </div>
    <section class="section section--tint"><div class="container">
      <h2>Related events</h2>
      <div class="event-grid" style="margin-top:1.5rem">${related.length ? related.map(renderEventCard).join("") : stateHTML({ icon: "calendar", title: "No related events yet", text: "More events in this category will show here." })}</div>
    </div></section>`;

  $("#share-btn").addEventListener("click", () => share(event));
  let count = attendees;
  const paintCount = () => { $("#attendee-count").textContent = count > 0 ? `${count} ${count === 1 ? "person is" : "people are"} going` : "Be the first to register"; };

  const area = $("#rsvp-area");
  async function paintRsvp() {
    paintCount();
    if (event.status !== "published" || ended) { area.innerHTML = '<p class="muted">Registration is closed.</p>'; return; }
    if (!session) { area.innerHTML = `<a class="btn btn--primary booking__cta" href="login.html?next=${encodeURIComponent("event.html?slug=" + event.slug)}">Log in to register</a>`; return; }
    if (isOwner) { area.innerHTML = `<p class="muted">This is your event.</p><a class="btn btn--ghost booking__cta" href="create-event.html?id=${event.id}">Edit event</a>`; return; }
    let reg = null;
    try { reg = await getMyRegistration(event.id, session.user.id); } catch { area.innerHTML = '<p class="muted">Couldn\'t check your registration. Refresh to try again.</p>'; return; }
    if (reg && reg.registration_status === "registered") {
      const link = event.event_type === "online" && safeUrl(event.online_url) ? `<a class="btn btn--primary booking__cta" href="${escapeHTML(safeUrl(event.online_url))}" target="_blank" rel="noopener noreferrer">Join online</a>` : "";
      area.innerHTML = `<p class="notice notice--ok">You're registered.</p>${link}<button class="btn btn--ghost booking__cta" type="button" id="rsvp-cancel">Cancel registration</button>${Number(event.price) > 0 ? '<p class="muted">Paid tickets are not refunded automatically. Contact the organizer about refunds.</p>' : ""}`;
      $("#rsvp-cancel").addEventListener("click", () => act(() => cancelRegistration(event.id, session.user.id), "Registration cancelled.", -1));
    } else {
      if (Number(event.price) > 0) {
        area.innerHTML = `<button class="btn btn--primary booking__cta" type="button" id="rsvp-go">Pay ${escapeHTML(formatPrice(event.price, event.currency))} and register</button><p class="muted">Pay by card or M-Pesa. Secure checkout by Paystack.</p>`;
        $("#rsvp-go").addEventListener("click", startCheckout);
      } else {
        area.innerHTML = '<button class="btn btn--primary booking__cta" type="button" id="rsvp-go">Register for this event</button>';
        $("#rsvp-go").addEventListener("click", () => act(() => registerForEvent(event.id, session.user.id), "You're registered.", 1));
      }
    }
  }
  async function startCheckout() {
    const btn = $("#rsvp-go");
    btn.disabled = true; btn.textContent = "Opening secure checkout…";
    try {
      const res = await apiPost("/api/checkout", { event_id: event.id });
      if (res.already_paid) { toast("You've already paid. You're registered.", "success"); count += 1; return paintRsvp(); }
      const host = new URL(res.authorization_url).hostname;
      if (!host.endsWith("paystack.com")) throw new Error("Unexpected payment address.");
      location.href = res.authorization_url;
    } catch (err) { toast(err.message, "error"); await paintRsvp(); }
  }
  async function act(fn, okMsg, delta) {
    area.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try { await fn(); count = Math.max(0, count + delta); toast(okMsg, "success"); }
    catch { toast("That didn't work. Please try again.", "error"); }
    await paintRsvp();
  }
  await initSave(event, session);
  await paintRsvp();
  renderIcons();
}
init();
