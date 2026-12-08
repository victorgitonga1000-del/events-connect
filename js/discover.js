// Discover page: real filtering, searching and paging through Supabase.
import { $, debounce } from "./utils.js";
import { isConfigured } from "./supabase.js";
import { fetchEvents, renderEventCard, stateHTML, skeletons } from "./events.js";
import { renderIcons } from "./ui.js";

const PAGE = 12;
const form = $("#filters"), results = $("#results"), count = $("#result-count"), more = $("#load-more");
let offset = 0, token = 0;

const filters = () => Object.fromEntries(new FormData(form));

function readParams() {
  const p = new URLSearchParams(location.search);
  for (const el of form.elements) if (el.name && p.has(el.name)) el.value = p.get(el.name);
}
function syncUrl(f) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v && !(k === "sort" && v === "upcoming")) p.set(k, v);
  history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
}

async function load(reset = true) {
  if (!isConfigured) {
    results.innerHTML = stateHTML({ icon: "plug", title: "Connect Supabase to see events", text: "Add your project URL and key to js/config.js." });
    return renderIcons();
  }
  const mine = ++token;
  const f = filters();
  if (reset) { offset = 0; results.innerHTML = skeletons(6); more.hidden = true; syncUrl(f); }
  more.disabled = true;
  try {
    const { events, total } = await fetchEvents({ ...f, limit: PAGE, offset });
    if (mine !== token) return;
    if (reset) results.innerHTML = "";
    if (!events.length && reset) {
      results.innerHTML = stateHTML({ icon: "search-x", title: "No events match", text: "Try different keywords or clear the filters.", actionLabel: "Clear filters", actionId: "empty-clear" });
    } else {
      results.insertAdjacentHTML("beforeend", events.map(renderEventCard).join(""));
    }
    offset += events.length;
    count.textContent = `${total} event${total === 1 ? "" : "s"} found`;
    more.hidden = offset >= total;
  } catch {
    if (mine !== token) return;
    results.innerHTML = stateHTML({ icon: "wifi-off", title: "Couldn't load events", text: "Check your connection and try again.", actionLabel: "Retry", actionId: "retry" });
    count.textContent = "";
  } finally {
    more.disabled = false;
    renderIcons();
  }
}

function clearFilters() { form.reset(); load(true); }

form.addEventListener("submit", (e) => { e.preventDefault(); load(true); });
form.addEventListener("change", () => load(true));
form.addEventListener("input", debounce((e) => { if (e.target.type === "search" || e.target.type === "text") load(true); }, 350));
$("#clear-filters").addEventListener("click", clearFilters);
more.addEventListener("click", () => load(false));
results.addEventListener("click", (e) => {
  const id = e.target.closest("button")?.id;
  if (id === "empty-clear") clearFilters();
  if (id === "retry") load(true);
});

readParams();
load(true);
