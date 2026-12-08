// Event registration (RSVP). Duplicates are blocked by a unique constraint in the database.
import { supabase } from "./supabase.js";

export async function getMyRegistration(eventId, userId) {
  const { data, error } = await supabase.from("event_registrations").select("id,registration_status").eq("event_id", eventId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function registerForEvent(eventId, userId) {
  const { error } = await supabase.from("event_registrations").insert({ event_id: eventId, user_id: userId });
  if (!error) return;
  if (error.code === "23505") {  // already has a row (e.g. cancelled earlier): reactivate it
    const { error: upErr } = await supabase.from("event_registrations").update({ registration_status: "registered" }).eq("event_id", eventId).eq("user_id", userId);
    if (upErr) throw upErr;
    return;
  }
  throw error;
}

export async function cancelRegistration(eventId, userId) {
  const { error } = await supabase.from("event_registrations").update({ registration_status: "cancelled" }).eq("event_id", eventId).eq("user_id", userId);
  if (error) throw error;
}

export async function listMyRegistrations(userId) {
  const { data, error } = await supabase.from("event_registrations")
    .select("id,registration_status,created_at,events(id,title,slug,cover_image_url,start_datetime,end_datetime,venue,city,event_type,status,price,currency)")
    .eq("user_id", userId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).filter((r) => r.events);
}
