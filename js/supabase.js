// Supabase client (browser). Publishable key only; Row Level Security enforces access.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

const cfg = window.EVENTS_CONNECT_CONFIG;
export const isConfigured = Boolean(cfg && cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes("YOUR-PROJECT"));
export const supabase = isConfigured ? createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY) : null;
