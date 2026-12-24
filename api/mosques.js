// Masjid and surau near a trip's route line, from OpenStreetMap through the public Overpass API.
// Free, no key. The route line is used for this request only, never stored or logged.
import { getUser } from '../lib/supabase.js';

const UA = 'GreenLight/1.0 (https://greenlight-six-lemon.vercel.app)';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in to find masjid and surau on your route.' });

  // The light route line saved by Work out distance: at most 80 [lat, lng] points inside Malaysia.
  const path = (Array.isArray(req.body?.path) ? req.body.path : []).slice(0, 100)
    .filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] > 0 && p[0] < 8 && p[1] > 99 && p[1] < 120);
  if (path.length < 2) return res.status(400).json({ error: 'Work out the distance first, so we know your route.' });

  const line = path.map(([lat, lng]) => lat.toFixed(4) + ',' + lng.toFixed(4)).join(',');
  const q = `[out:json][timeout:25];nwr[amenity=place_of_worship][religion=muslim](around:1500,${line});out center tags 300;`;
  const r = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q),
  }).catch(() => null);
  const o = r ? await r.json().catch(() => null) : null;
  if (!r?.ok || !o) {
    console.error('mosques', r?.status);
    return res.status(502).json({ error: r?.status === 429 ? 'The map service is busy. Try again in a minute.' : 'The map service did not answer. Try again later.' });
  }
  // [lat, lng, name, 1 masjid | 0 surau]
  const list = (o.elements || []).map(e => {
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon, t = e.tags || {};
    const name = String(t['name:ms'] || t.name || t['name:en'] || '').slice(0, 80);
    return Number.isFinite(lat) ? [+lat.toFixed(5), +lng.toFixed(5), name, /surau|musolla|musalla|musholla/i.test(name) || t.building === 'surau' ? 0 : 1] : null;
  }).filter(Boolean);
  res.status(200).json({ list });
}
