// Contact form: client checks, Cloudflare Turnstile, then POST /api/contact (validated again on the server).
import { $ } from "./utils.js";
import { toast } from "./ui.js";
import { apiPost } from "./api.js";

const form = $("#contact-form");
const siteKey = window.EVENTS_CONNECT_CONFIG && window.EVENTS_CONNECT_CONFIG.TURNSTILE_SITE_KEY;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
let widgetId = null, token = "", lastSent = 0;

function setError(name, message) {
  $(`[data-error-for="${name}"]`).textContent = message;
  form.elements[name].setAttribute("aria-invalid", message ? "true" : "false");
  return !message;
}
function status(message, type = "error") {
  const el = $("#contact-status");
  el.textContent = message; el.dataset.type = type; el.hidden = !message;
}
function loadTurnstile() {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve();
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true; s.onload = resolve; s.onerror = reject;
    document.head.append(s);
  });
}
async function initTurnstile() {
  if (!siteKey) { status("Spam protection isn't configured. Set TURNSTILE_SITE_KEY (see the README)."); return; }
  try {
    await loadTurnstile();
    widgetId = window.turnstile.render("#turnstile-box", { sitekey: siteKey, callback: (t) => { token = t; }, "expired-callback": () => { token = ""; }, "error-callback": () => { token = ""; } });
  } catch { status("Couldn't load the spam check. Refresh the page and try again."); }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  status("");
  const v = { name: form.name.value.trim(), email: form.email.value.trim(), subject: form.subject.value.trim(), message: form.message.value.trim() };
  const ok = [
    setError("name", v.name.length >= 2 && v.name.length <= 100 ? "" : "Enter your name (2 to 100 characters)."),
    setError("email", EMAIL_RE.test(v.email) && v.email.length <= 254 ? "" : "Enter a valid email address."),
    setError("subject", v.subject.length >= 3 && v.subject.length <= 150 ? "" : "Enter a subject (3 to 150 characters)."),
    setError("message", v.message.length >= 10 && v.message.length <= 5000 ? "" : "Write a message of 10 to 5,000 characters."),
  ].every(Boolean);
  if (!ok) return;
  if (!token) return status("Please complete the spam check first.");
  if (Date.now() - lastSent < 30000) return status("Please wait a moment before sending another message.");

  const btn = $("button[type=submit]", form);
  btn.disabled = true; btn.textContent = "Sending…";
  try {
    await apiPost("/api/contact", { ...v, website: form.website.value, token }, { auth: false });
    lastSent = Date.now(); form.reset();
    toast("Message sent.", "success");
    status("Thanks. Your message has been sent and we'll reply by email.", "success");
  } catch (err) { toast(err.message, "error"); status(err.message); }
  finally {
    btn.disabled = false; btn.textContent = "Send message";
    token = ""; if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);  // tokens are single use
  }
});
initTurnstile();
