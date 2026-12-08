// Authentication helpers (Supabase Auth, email + password).
import { supabase, isConfigured } from "./supabase.js";
import { $ } from "./utils.js";

const SAFE_NEXT = /^[a-z0-9-]+\.html(\?[\w=&%.-]*)?$/i;

/** Only allow redirects to local pages, never to another site. */
export function safeNext(raw, fallback = "dashboard.html") {
  return raw && SAFE_NEXT.test(raw) ? raw : fallback;
}

export async function getSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/** Call at the top of private pages. Redirects to login if signed out. */
export async function requireAuth() {
  const session = await getSession();
  if (!session) {
    // Cloudflare serves clean URLs (/dashboard), so make sure the return path ends in .html.
    let page = location.pathname.split("/").pop() || "index";
    if (!page.endsWith(".html")) page += ".html";
    const here = page + location.search;
    location.replace(`login.html?next=${encodeURIComponent(here)}`);
    return null;
  }
  return session;
}

const FRIENDLY_ERRORS = [
  [/invalid login credentials/i, "Email or password is incorrect."],
  [/email not confirmed/i, "Confirm your email first. Check your inbox for the link we sent."],
  [/rate limit|too many/i, "Too many attempts. Wait a few minutes and try again."],
  [/password should be|weak/i, "Choose a stronger password with at least 8 characters."],
  [/same password/i, "Choose a password you haven't used for this account."],
  [/network|failed to fetch/i, "Can't reach the server. Check your connection and try again."],
];
export function friendlyError(error) {
  const msg = (error && error.message) || "";
  const hit = FRIENDLY_ERRORS.find(([re]) => re.test(msg));
  return hit ? hit[1] : "Something went wrong. Please try again.";
}

function ensureConfigured() {
  if (!isConfigured) throw new Error("Supabase isn't configured. Add your keys to js/config.js.");
}

export async function signUp({ fullName, email, password, role }) {
  ensureConfigured();
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: { data: { full_name: fullName, role }, emailRedirectTo: `${location.origin}/login.html` },
  });
  if (error) throw error;
  // With email confirmation on, an existing address returns a user with no identities.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    throw new Error("This email is already registered. Log in instead.");
  }
  return { needsConfirmation: !data.session };
}

export async function signIn({ email, password }) {
  ensureConfigured();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
  location.href = "index.html";
}

export async function sendPasswordReset(email) {
  ensureConfigured();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password.html` });
  if (error) throw error;
}

export async function updatePassword(password) {
  ensureConfigured();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/** Swap "Log in" for "Dashboard" + "Log out" in the header when signed in. */
export async function initAuthNav() {
  const slot = $("#nav-auth");
  if (!slot) return;
  const session = await getSession();
  if (!session) return;
  slot.innerHTML = '<a href="dashboard.html">Dashboard</a>';
  const li = document.createElement("li");
  li.innerHTML = '<button class="btn btn--ghost" type="button" id="logout-btn">Log out</button>';
  slot.after(li);
  $("#logout-btn").addEventListener("click", signOut);
}
