// Production build for Cloudflare Pages: copies the site into dist/ and generates js/config.js from environment variables.
// Only site files are copied, so README, SQL and scripts are never published. Secrets are never written to dist/.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist");
const fail = (msg) => { console.error(`Build failed: ${msg}`); process.exit(1); };

// Local convenience: read .dev.vars (KEY=value lines) for any variable not already set.
const devVars = path.join(root, ".dev.vars");
if (fs.existsSync(devVars)) {
  for (const line of fs.readFileSync(devVars, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
const turnstile = (process.env.TURNSTILE_SITE_KEY || "").trim();
if (!url || !key) fail("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as environment variables.");
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) fail("SUPABASE_URL must look like https://your-project.supabase.co (no path).");
if (turnstile && !/^[0-9A-Za-z_-]{10,}$/.test(turnstile)) fail("TURNSTILE_SITE_KEY looks invalid.");

// Refuse secret keys: they must never ship to the browser.
if (key.startsWith("sb_secret_")) fail("that is a secret key. Use the publishable (anon) key.");
const parts = key.split(".");
if (parts.length === 3) {
  try { if (JSON.parse(Buffer.from(parts[1], "base64url").toString()).role === "service_role") fail("that is the service_role key. Use the anon/publishable key."); }
  catch { /* not a JWT we can read; continue */ }
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "js"), { recursive: true });
for (const f of fs.readdirSync(root)) if (f.endsWith(".html")) fs.copyFileSync(path.join(root, f), path.join(out, f));
for (const dir of ["css", "js", "assets"]) {
  const src = path.join(root, dir);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(out, dir), { recursive: true, filter: (p) => !/config(\.example)?\.js$/.test(p) && !p.endsWith(".gitkeep") });
}
if (fs.existsSync(path.join(root, "_headers"))) fs.copyFileSync(path.join(root, "_headers"), path.join(out, "_headers"));

const config = { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key };
if (turnstile) config.TURNSTILE_SITE_KEY = turnstile;
fs.writeFileSync(path.join(out, "js", "config.js"), `window.EVENTS_CONNECT_CONFIG = ${JSON.stringify(config, null, 2)};\n`);
console.log(`Built ${fs.readdirSync(out).length} items into dist/`);
