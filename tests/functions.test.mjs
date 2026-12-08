// Tests for the Pages Functions, using mocked Supabase, Paystack, Turnstile and Resend. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { onRequestPost as contact } from "../functions/api/contact.js";
import { onRequestPost as checkout } from "../functions/api/checkout.js";
import { onRequestPost as webhook } from "../functions/api/paystack-webhook.js";
import { onRequestPost as verifyPayment } from "../functions/api/verify-payment.js";
import { onRequestPost as cancelEvent } from "../functions/api/cancel-event.js";

const EV = "11111111-1111-4111-8111-111111111111", OWNER = "22222222-2222-4222-8222-222222222222", BUYER = "33333333-3333-4333-8333-333333333333";
const REF = "ec_" + "a".repeat(32);
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test", TURNSTILE_SECRET_KEY: "ts", PAYSTACK_SECRET_KEY: "sk_test_abc", RESEND_API_KEY: "re_x", EMAIL_FROM: "Events <no-reply@example.com>" };
const tokens = { owner: { id: OWNER, email: "owner@example.com" }, buyer: { id: BUYER, email: "buyer@example.com" } };

let calls, state;
function reset(over = {}) {
  calls = [];
  state = { turnstile: true, event: { id: EV, title: "Big <Show>", slug: "big-show-abc", organizer_id: OWNER, status: "published", end_datetime: new Date(Date.now() + 864e5).toISOString(), start_datetime: new Date(Date.now() + 8e7).toISOString(), price: "2500.00", currency: "KES", contact_email: "org@example.com" },
    order: { reference: REF, event_id: EV, event_title: "Big Show", user_id: BUYER, amount: "2500.00", currency: "KES", status: "pending" }, regs: [], paystackVerify: { status: true, data: { status: "success", amount: 250000, currency: "KES" } }, ...over };
}
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const method = init.method || "GET"; const body = typeof init.body === "string" ? init.body : null;
  calls.push({ url, method, body });
  const ok = (data, status = 200) => new Response(JSON.stringify(data), { status });
  if (url.includes("siteverify")) return ok({ success: state.turnstile });
  if (url.endsWith("/auth/v1/user")) { const t = (init.headers.authorization || "").replace("Bearer ", ""); return tokens[t] ? ok(tokens[t]) : ok({}, 401); }
  if (url.includes("/rest/v1/events?") && method === "GET") return ok([state.event]);
  if (url.includes("/rest/v1/orders?") && method === "GET") return ok(url.includes("status=eq.paid") ? [] : state.order ? [state.order] : []);
  if (url.includes("/rest/v1/event_registrations?") && method === "GET") return ok(state.regs);
  if (url.includes("/rest/v1/")) return new Response(null, { status: 201 });
  if (url.includes("transaction/initialize")) return ok({ status: true, data: { authorization_url: "https://checkout.paystack.com/abc" } });
  if (url.includes("transaction/verify")) return ok(state.paystackVerify);
  if (url.includes("resend.com")) return ok({ data: [] });
  throw new Error("Unexpected fetch: " + url);
};
const req = (body, headers = {}, raw) => new Request("https://site.test/api/x", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: raw ?? JSON.stringify(body) });
const sent = (frag, m) => calls.filter((c) => c.url.includes(frag) && (!m || c.method === m));
const goodContact = { name: "Amina", email: "a@example.com", subject: "Hello", message: "A real message here.", token: "tok" };

test("contact: rejects when Turnstile fails", async () => { reset({ turnstile: false }); const r = await contact({ request: req(goodContact), env }); assert.equal(r.status, 400); assert.equal(sent("contact_messages").length, 0); });
test("contact: stores a valid message after Turnstile passes", async () => { reset(); const r = await contact({ request: req(goodContact), env }); assert.equal(r.status, 200); assert.equal(sent("contact_messages", "POST").length, 1); });
test("contact: validates server-side", async () => { reset(); const r = await contact({ request: req({ ...goodContact, email: "nope" }), env }); assert.equal(r.status, 422); });
test("contact: honeypot pretends success without saving", async () => { reset(); const r = await contact({ request: req({ ...goodContact, website: "spam.com" }), env }); assert.equal(r.status, 200); assert.equal(sent("contact_messages").length, 0); });

test("checkout: requires login", async () => { reset(); assert.equal((await checkout({ request: req({ event_id: EV }), env })).status, 401); });
test("checkout: charges the database price, ignoring anything the browser sends", async () => {
  reset(); const r = await checkout({ request: req({ event_id: EV, amount: 1 }, { authorization: "Bearer buyer" }), env });
  assert.equal(r.status, 200); assert.match((await r.json()).authorization_url, /paystack/);
  const init = JSON.parse(sent("transaction/initialize")[0].body); assert.equal(init.amount, 250000); assert.equal(init.currency, "KES");
  const order = JSON.parse(sent("/rest/v1/orders", "POST")[0].body); assert.equal(order.amount, 2500); assert.equal(order.user_id, BUYER);
});
test("checkout: free events and own events are refused", async () => {
  reset({ event: { ...state.event, price: "0.00" } }); assert.equal((await checkout({ request: req({ event_id: EV }, { authorization: "Bearer buyer" }), env })).status, 400);
  reset(); assert.equal((await checkout({ request: req({ event_id: EV }, { authorization: "Bearer owner" }), env })).status, 409);
});
test("checkout: unsupported currency is refused", async () => { reset(); reset({ event: { ...state.event, currency: "USD" } }); assert.equal((await checkout({ request: req({ event_id: EV }, { authorization: "Bearer buyer" }), env })).status, 400); });

async function signed(payload, secret = env.PAYSTACK_SECRET_KEY) {
  const raw = JSON.stringify(payload); return { raw, sig: crypto.createHmac("sha512", secret).update(raw).digest("hex") };
}
test("webhook: rejects a bad signature", async () => { reset(); const { raw } = await signed({ event: "charge.success" }); const r = await webhook({ request: req(null, { "x-paystack-signature": "bad" }, raw), env }); assert.equal(r.status, 401); assert.equal(sent("/rest/v1/").length, 0); });
test("webhook: verified payment marks the order paid and registers the buyer", async () => {
  reset(); const { raw, sig } = await signed({ event: "charge.success", data: { reference: REF } });
  const r = await webhook({ request: req(null, { "x-paystack-signature": sig }, raw), env }); assert.equal(r.status, 200);
  assert.ok(sent("transaction/verify").length === 1, "payment is re-verified with Paystack");
  assert.equal(JSON.parse(sent("/rest/v1/orders", "PATCH")[0].body).status, "paid");
  assert.equal(JSON.parse(sent("/rest/v1/event_registrations", "POST")[0].body).user_id, BUYER);
});
test("webhook: wrong amount is never marked paid", async () => {
  reset({ paystackVerify: { status: true, data: { status: "success", amount: 100, currency: "KES" } } }); const { raw, sig } = await signed({ event: "charge.success", data: { reference: REF } });
  await webhook({ request: req(null, { "x-paystack-signature": sig }, raw), env });
  assert.equal(sent("/rest/v1/orders", "PATCH").length, 0); assert.equal(sent("/rest/v1/event_registrations", "POST").length, 0);
});
test("verify-payment: another user's order is hidden", async () => { reset(); const r = await verifyPayment({ request: req({ reference: REF }, { authorization: "Bearer owner" }), env }); assert.equal(r.status, 404); });
test("verify-payment: pending payments report pending", async () => { reset({ paystackVerify: { status: true, data: { status: "pending" } } }); const r = await verifyPayment({ request: req({ reference: REF }, { authorization: "Bearer buyer" }), env }); assert.equal(r.status, 202); });

test("cancel-event: only the owner can cancel", async () => { reset(); const r = await cancelEvent({ request: req({ event_id: EV }, { authorization: "Bearer buyer" }), env }); assert.equal(r.status, 404); assert.equal(sent("/rest/v1/events", "PATCH").length, 0); });
test("cancel-event: cancels and emails each attendee separately, escaping the title", async () => {
  reset({ regs: [{ profiles: { email: "a@example.com" } }, { profiles: { email: "b@example.com" } }, { profiles: { email: "a@example.com" } }] });
  const r = await cancelEvent({ request: req({ event_id: EV }, { authorization: "Bearer owner" }), env }); const out = await r.json();
  assert.equal(out.recipients, 2); assert.equal(out.sent, 2);
  assert.equal(JSON.parse(sent("/rest/v1/events", "PATCH")[0].body).status, "cancelled");
  const batch = JSON.parse(sent("resend.com")[0].body); assert.equal(batch.length, 2); assert.deepEqual(batch[0].to, ["a@example.com"]);
  assert.ok(batch[0].html.includes("Big &lt;Show&gt;") && !batch[0].html.includes("<Show>"));
});
test("cancel-event: already cancelled sends nothing; missing email config still cancels", async () => {
  reset({ event: { ...state.event, status: "cancelled" } }); await cancelEvent({ request: req({ event_id: EV }, { authorization: "Bearer owner" }), env }); assert.equal(sent("resend.com").length, 0);
  reset({ regs: [{ profiles: { email: "a@example.com" } }] }); const r = await cancelEvent({ request: req({ event_id: EV }, { authorization: "Bearer owner" }), env: { ...env, RESEND_API_KEY: "" } });
  const out = await r.json(); assert.equal(out.configured, false); assert.equal(sent("/rest/v1/events", "PATCH").length, 1);
});
