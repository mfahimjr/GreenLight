// Trip distance and driving time from OpenStreetMap: Nominatim finds the two places, OSRM finds
// the driving route. Free, no key. The places are used for this request only, never stored or logged.
import { getUser } from '../lib/supabase.js';

// Nominatim's usage policy asks every app to identify itself.
const UA = 'GreenLight/1.0 (https://greenlight-six-lemon.vercel.app)';

async function find(q) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ format: 'jsonv2', countrycodes: 'my', limit: '1', q }), {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en' },
  }).catch(() => null);
  if (!r?.ok) throw new Error('geocode ' + r?.status);
  const [p] = await r.json();
  return p ? { lat: +p.lat, lng: +p.lon, name: p.display_name } : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in to work out the distance.' });

  const from = String(req.body?.from || '').trim().slice(0, 120), to = String(req.body?.to || '').trim().slice(0, 120);
  if (!from || !to) return res.status(400).json({ error: 'Type where you are leaving from and where you are going.' });

  let a, b;
  try {
    // One after the other: Nominatim allows one request a second per app.
    a = await find(from);
    b = a && await find(to);
  } catch (e) {
    console.error('route', e.message);
    return res.status(502).json({ error: 'The map service did not answer. Try again, or type the distance yourself.' });
  }
  if (!a) return res.status(404).json({ error: `Couldn't find "${from}". Try adding the town or state.` });
  if (!b) return res.status(404).json({ error: `Couldn't find "${to}". Try adding the town or state.` });

  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=simplified&geometries=geojson`, { headers: { 'User-Agent': UA } }).catch(() => null);
  const o = r ? await r.json().catch(() => ({})) : {};
  const route = o.routes?.[0];
  if (!r?.ok || o.code !== 'Ok' || !route) {
    if (o.code === 'NoRoute') return res.status(422).json({ error: 'No driving route found between these places.' });
    console.error('route', r?.status, o.code);
    return res.status(502).json({ error: 'The map service did not answer. Try again, or type the distance yourself.' });
  }
  // A light copy of the route line (at most 80 points) so the page can look for R&R stops along it.
  const line = route.geometry?.coordinates || [], step = Math.max(1, Math.ceil(line.length / 80));
  const path = line.filter((_, i) => i % step === 0 || i === line.length - 1).map(([lng, lat]) => [+lat.toFixed(4), +lng.toFixed(4)]);
  res.status(200).json({ km: Math.max(1, Math.round(route.distance / 1000)), mins: Math.round(route.duration / 60), from: a.name, to: b.name, path });
}
