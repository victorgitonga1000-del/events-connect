// Return page after Paystack checkout: confirms the payment with our server, then shows the result.
import { $, escapeHTML } from "./utils.js";
import { requireAuth } from "./auth.js";
import { apiPost } from "./api.js";
import { renderIcons } from "./ui.js";

const session = await requireAuth();
const root = $("#pay-root");
const params = new URLSearchParams(location.search);
const reference = params.get("reference") || params.get("trxref") || "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function show(icon, title, text, actions = "") {
  root.innerHTML = `<div class="state"><i data-lucide="${icon}" aria-hidden="true"></i><h2>${escapeHTML(title)}</h2><p>${escapeHTML(text)}</p><div class="actions">${actions}</div></div>`;
  renderIcons();
}

if (session) {
  if (!/^ec_[a-f0-9]{32}$/.test(reference)) show("circle-alert", "No payment found", "Open this page from the payment confirmation, or check your dashboard.", '<a class="btn btn--primary" href="dashboard.html">Go to dashboard</a>');
  else {
    show("loader", "Confirming your payment…", "This usually takes a few seconds. Please don't close this page.");
    let done = false;
    for (let i = 0; i < 8 && !done; i++) {
      try {
        const res = await apiPost("/api/verify-payment", { reference });
        if (res.status === "paid") {
          const link = res.event && res.event.slug ? `<a class="btn btn--primary" href="event.html?slug=${encodeURIComponent(res.event.slug)}">View event</a>` : "";
          show("circle-check", "Payment received", `You're registered${res.event && res.event.title ? ` for ${res.event.title}` : ""}.`, `${link}<a class="btn btn--ghost" href="dashboard.html#registrations">My registrations</a>`);
          done = true;
        } else await wait(2500);
      } catch (err) {
        show("circle-x", "We couldn't confirm the payment", err.message, '<a class="btn btn--ghost" href="dashboard.html">Go to dashboard</a>');
        done = true;
      }
    }
    if (!done) show("clock", "Still waiting for the payment", "If you paid, your registration will appear on your dashboard shortly. Check back in a few minutes before paying again.", '<a class="btn btn--primary" href="dashboard.html#registrations">My registrations</a>');
  }
}
