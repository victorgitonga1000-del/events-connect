// Calls to our own server functions (/api/*). Sends the user's session token when auth is needed.
import { getSession } from "./auth.js";

export class ApiError extends Error {
  constructor(status, message, data = {}) { super(message); this.name = "ApiError"; this.status = status; this.data = data; }
}

export async function apiPost(path, body, { auth = true } = {}) {
  const headers = { "content-type": "application/json" };
  if (auth) {
    const session = await getSession();
    if (!session) throw new ApiError(401, "Please log in again.");
    headers.authorization = `Bearer ${session.access_token}`;
  }
  let res;
  try { res = await fetch(path, { method: "POST", headers, body: JSON.stringify(body) }); }
  catch { throw new ApiError(0, "Can't reach the server. Check your connection."); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 404 && !data.error) throw new ApiError(404, "This feature needs the deployed site, or `npm run dev:full` locally.");
  if (!res.ok && res.status !== 202) throw new ApiError(res.status, data.error || "Something went wrong. Please try again.", data);
  return { httpStatus: res.status, ...data };
}
