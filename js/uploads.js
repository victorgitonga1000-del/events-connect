// Image upload helpers shared by profile avatars (Phase 4) and event covers (Phase 5).
import { supabase } from "./supabase.js";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Returns an error message, or "" if the file is acceptable. */
export function validateImage(file) {
  if (!file) return "Choose an image first.";
  if (!TYPES[file.type]) return "Use a JPG, PNG or WebP image.";
  if (file.size > MAX_IMAGE_BYTES) return "The image must be 5 MB or smaller.";
  return "";
}

export function previewImage(file, imgEl) {
  const url = URL.createObjectURL(file);
  imgEl.onload = () => URL.revokeObjectURL(url);
  imgEl.src = url;
}

/** Uploads to {userId}/{folder}/{random}.ext in the event-images bucket and returns the public URL. */
export async function uploadImage(file, userId, folder) {
  const problem = validateImage(file);
  if (problem) throw new Error(problem);
  const path = `${userId}/${folder}/${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await supabase.storage.from("event-images").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) throw error;
  return supabase.storage.from("event-images").getPublicUrl(path).data.publicUrl;
}
