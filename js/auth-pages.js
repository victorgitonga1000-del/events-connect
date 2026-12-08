// Form handlers for login, signup, forgot-password and reset-password pages.
import { $ } from "./utils.js";
import { toast } from "./ui.js";
import { isConfigured } from "./supabase.js";
import { signUp, signIn, sendPasswordReset, updatePassword, getSession, friendlyError, safeNext } from "./auth.js";

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const next = () => safeNext(new URLSearchParams(location.search).get("next"));

function status(form, message, type = "error") {
  const el = $(".form-status", form);
  el.textContent = message;
  el.dataset.type = type;
  el.hidden = !message;
}
function fieldError(form, name, message) {
  const input = form.elements[name];
  const err = $(`[data-error-for="${name}"]`, form);
  if (err) err.textContent = message || "";
  input.setAttribute("aria-invalid", message ? "true" : "false");
  return !message;
}
const checkEmail = (f) => fieldError(f, "email", EMAIL_RE.test(f.email.value.trim()) ? "" : "Enter a valid email address.");
const checkPassword = (f) => fieldError(f, "password", f.password.value.length >= 8 ? "" : "Use at least 8 characters.");

async function run(form, task) {
  const btn = $("button[type=submit]", form);
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = "Please wait…"; status(form, "");
  try { await task(); }
  catch (err) { const m = err.message && /already registered|isn't configured/.test(err.message) ? err.message : friendlyError(err); status(form, m); toast(m, "error"); }
  finally { btn.disabled = false; btn.textContent = label; }
}

function wire(id, handler) {
  const form = document.getElementById(id);
  if (!form) return;
  if (!isConfigured) status(form, "Supabase isn't configured yet. Add your keys to js/config.js.");
  form.addEventListener("submit", (e) => { e.preventDefault(); handler(form); });
}

wire("login-form", async (f) => {
  if (![checkEmail(f), fieldError(f, "password", f.password.value ? "" : "Enter your password.")].every(Boolean)) return;
  await run(f, async () => {
    await signIn({ email: f.email.value.trim(), password: f.password.value });
    toast("Welcome back.", "success");
    location.href = next();
  });
});

wire("signup-form", async (f) => {
  const name = f.full_name.value.trim();
  const ok = [fieldError(f, "full_name", name.length >= 2 ? "" : "Enter your full name."), checkEmail(f), checkPassword(f),
    fieldError(f, "confirm", f.confirm.value === f.password.value ? "" : "Passwords don't match.")];
  if (!ok.every(Boolean)) return;
  await run(f, async () => {
    const { needsConfirmation } = await signUp({ fullName: name, email: f.email.value.trim(), password: f.password.value, role: f.role.value });
    if (needsConfirmation) {
      status(f, "Account created. Check your email to confirm it, then log in.", "success");
      toast("Account created. Confirm your email to continue.", "success");
      f.reset();
    } else { toast("Account created.", "success"); location.href = next(); }
  });
});

wire("forgot-form", async (f) => {
  if (!checkEmail(f)) return;
  await run(f, async () => {
    await sendPasswordReset(f.email.value.trim());
    status(f, "If an account exists for that email, a reset link is on its way.", "success");
  });
});

// Reset page: the emailed link signs the user in temporarily; only then can the password change.
const resetForm = document.getElementById("reset-form");
if (resetForm) {
  resetForm.querySelectorAll("input, button").forEach((el) => (el.disabled = true));
  getSession().then((session) => {
    if (session) resetForm.querySelectorAll("input, button").forEach((el) => (el.disabled = false));
    else status(resetForm, "This reset link is invalid or has expired. Request a new one from the Forgot password page.");
  });
  wire("reset-form", async (f) => {
    if (![checkPassword(f), fieldError(f, "confirm", f.confirm.value === f.password.value ? "" : "Passwords don't match.")].every(Boolean)) return;
    await run(f, async () => {
      await updatePassword(f.password.value);
      toast("Password updated.", "success");
      location.href = "dashboard.html";
    });
  });
}
