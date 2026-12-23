// Server-side Supabase helpers. Every call runs as the signed-in user (their access token),
// so row-level security applies; the server never holds a service-role key.
const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;

export const configured = () => Boolean(URL_ && KEY);

// Returns { id, email, token } for a valid "Authorization: Bearer <access token>", else null.
export async function getUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || !configured()) return null;
  const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${token}` } }).catch(() => null);
  if (!r?.ok) return null;
  const u = await r.json().catch(() => null);
  return u?.id ? { id: u.id, email: u.email, token } : null;
}

// PostgREST call as the user.
export const rest = (path, token, init = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });

// Calls a database function with only the public key (no user). Used by the reminder cron,
// whose function checks its own secret.
export const rpc = (name, body) =>
  fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
