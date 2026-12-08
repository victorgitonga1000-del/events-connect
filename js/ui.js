// Shared UI behaviour: navigation, toasts, icons, hero search.
import { $, $$ } from "./utils.js";
import { initAuthNav } from "./auth.js";
import { supabase, isConfigured } from "./supabase.js";

export function toast(message, type = "info") {
  let region = $("#toast-region");
  if (!region) {
    region = document.createElement("div");
    region.id = "toast-region";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  const el = document.createElement("div");
  el.className = `toast toast--${type}`;
  el.textContent = message;
  region.append(el);
  setTimeout(() => el.remove(), 4500);
}

export function renderIcons() {
  if (window.lucide) window.lucide.createIcons();
}

function initNav() {
  const toggle = $("#nav-toggle");
  const menu = $("#nav-menu");
  if (!toggle || !menu) return;
  toggle.addEventListener("click", () => {
    const open = menu.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  $$("a", menu).forEach((a) => a.addEventListener("click", () => {
    menu.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
  }));
}

function initHeroSearch() {
  const form = $("#hero-search");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    const q = form.q.value.trim();
    const loc = form.location.value.trim();
    if (q) params.set("q", q);
    if (loc) params.set("location", loc);
    window.location.href = `discover.html${params.toString() ? "?" + params : ""}`;
  });
}

function initNewsletter() {
  const form = $("#newsletter-form");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#nl-email").value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast("Enter a valid email address.", "error");
    if (!isConfigured) return toast("Supabase isn't configured yet.", "error");
    const { error } = await supabase.from("newsletter_subscribers").insert({ email });
    if (error && error.code !== "23505") return toast("Couldn't subscribe. Try again.", "error");
    form.reset();
    toast("You're subscribed.", "success");  // duplicate emails also read as success
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();
  initNav();
  initHeroSearch();
  initNewsletter();
  initAuthNav();
  renderIcons();
});
