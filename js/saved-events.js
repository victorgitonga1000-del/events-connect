// Bookmarks. One row per (event, user); the database blocks duplicates.
import { supabase } from "./supabase.js";

export async function isSaved(eventId, userId) {
  const { data, error } = await supabase.from("saved_events").select("id").eq("event_id", eventId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}
export async function saveEvent(eventId, userId) {
  const { error } = await supabase.from("saved_events").insert({ event_id: eventId, user_id: userId });
  if (error && error.code !== "23505") throw error;  // already saved is fine
}
export async function unsaveEvent(eventId, userId) {
  const { error } = await supabase.from("saved_events").delete().eq("event_id", eventId).eq("user_id", userId);
  if (error) throw error;
}
export async function listSaved(userId) {
  const { data, error } = await supabase.from("saved_events")
    .select("id,created_at,events(id,title,slug,cover_image_url,start_datetime,end_datetime,venue,city,event_type,status,price,currency)")
    .eq("user_id", userId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).filter((r) => r.events);
}
