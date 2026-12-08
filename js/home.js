// Homepage: featured, upcoming and nearby events from Supabase.
import { $, $$ } from "./utils.js";
import { isConfigured } from "./supabase.js";
import { fetchEvents, fetchCities, renderEventCard, stateHTML, skeletons } from "./events.js";
import { renderIcons } from "./ui.js";

const CITY_KEY = "ec_city";
const getStoredCity = () => { try { return localStorage.getItem(CITY_KEY); } catch { return null; } };
const storeCity = (c) => { try { localStorage.setItem(CITY_KEY, c); } catch { /* storage unavailable */ } };

async function fill(selector, params, empty) {
  const el = $(selector);
  if (!el) return;
  el.innerHTML = skeletons(3);
  try {
    const { events } = await fetchEvents(params);
    el.innerHTML = events.length ? events.map(renderEventCard).join("") : stateHTML(empty);
  } catch {
    el.innerHTML = stateHTML({ icon: "wifi-off", title: "Couldn't load events", text: "Check your connection and refresh the page." });
  }
  renderIcons();
}

async function initNearby() {
  const chips = $("#city-chips");
  if (!chips) return;
  let cities = [];
  try { cities = await fetchCities(); } catch { /* handled below */ }
  if (!cities.length) {
    $("#nearby-events").innerHTML = stateHTML({ icon: "map-pin", title: "No local events yet", text: "Events will be grouped by city once organizers publish them." });
    return renderIcons();
  }
  let current = cities.includes(getStoredCity()) ? getStoredCity() : cities[0];
  const paint = () => {
    chips.innerHTML = cities.slice(0, 8).map((c) => `<button type="button" class="chip" aria-pressed="${c === current}" data-city="${c.replace(/"/g, "&quot;")}">${c.replace(/</g, "&lt;")}</button>`).join("");
  };
  const load = () => fill("#nearby-events", { city: current, limit: 3 }, { icon: "map-pin", title: `Nothing in ${current} yet`, text: "Try another city." });
  chips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-city]");
    if (!b) return;
    current = b.dataset.city; storeCity(current); paint(); load();
  });
  paint(); load();
}

if (isConfigured) {
  fill("#featured-events", { featured: true, limit: 3 }, { icon: "star", title: "No featured events yet", text: "Featured events are chosen by the Events Connect team.", actionLabel: "Browse all events", actionHref: "discover.html" });
  fill("#upcoming-events", { limit: 6 }, { icon: "calendar-clock", title: "Nothing scheduled yet", text: "Be the first to publish an event.", actionLabel: "Create an event", actionHref: "create-event.html" });
  initNearby();
} else {
  ["#featured-events", "#upcoming-events", "#nearby-events"].forEach((s) => {
    $(s).innerHTML = stateHTML({ icon: "plug", title: "Connect Supabase to see events", text: "Add your project URL and key to js/config.js." });
  });
  renderIcons();
}
