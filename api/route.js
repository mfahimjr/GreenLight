// Trip distance and driving time from OpenStreetMap: Nominatim finds the two places, OSRM finds
// the driving route. Free, no key. With GOOGLE_PLACES_KEY (and the Routes API enabled on it) the
// one-way toll is estimated by Google Routes. The places are used for this request only, never stored or logged.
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

// Google Routes toll estimate for a car, in RM. Returns { toll } (a number), { toll: null } when the route
// has tolls with no known price, {} when there are no tolls, or undefined when it can't tell. Never throws.
async function toll(a, b) {
  const key = process.env.GOOGLE_PLACES_KEY;
  if (!key) return;
  const at = p => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.travelAdvisory.tollInfo' },
    body: JSON.stringify({ origin: at(a), destination: at(b), travelMode: 'DRIVE', extraComputations: ['TOLLS'], regionCode: 'my' }),
  }).catch(() => null);
  const o = r ? await r.json().catch(() => ({})) : {};
  if (!r?.ok) { console.error('route toll', r?.status, o?.error?.status); return; }
  const info = o.routes?.[0]?.travelAdvisory?.tollInfo;
  if (!info) return {};
  const p = (info.estimatedPrice || []).find(x => x.currencyCode === 'MYR');
  return { toll: p ? Math.round((+p.units || 0) * 100 + (p.nanos || 0) / 1e7) / 100 : null };
}

// A saved pin sent by the page (a favourite place), used instead of looking the place up. Malaysia only.
const pt = (p, name) => p && Number.isFinite(+p.lat) && Number.isFinite(+p.lng) && +p.lat > 0 && +p.lat < 8 && +p.lng > 99 && +p.lng < 120 ? { lat: +p.lat, lng: +p.lng, name } : null;

// A Google Maps link saved with a favourite place. Only Google Maps addresses are opened (short links are
// followed up to 4 redirects). Uses the coordinates in the link, or else looks up the place name in it.
const GOOGLE = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.com(\.my)?)$/;
const inLink = u => u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll|destination|center)=(-?\d+\.\d+)(?:,|%2C)\s*\+?(-?\d+\.\d+)/i);
async function fromLink(link, name) {
  let u = String(link || '').trim().slice(0, 1000), url = null;
  for (let i = 0; i < 5 && u; i++) {
    try { url = new URL(u); } catch { return null; }
    if (url.protocol !== 'https:' || !GOOGLE.test(url.hostname)) return null;
    let d = u; try { d = decodeURIComponent(u); } catch {}
    const m = inLink(d);
    if (m) return pt({ lat: m[1], lng: m[2] }, name);
    if (i === 4) break;
    const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': UA } }).catch(() => null);
    const next = r && r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!next) break;
    u = new URL(next, u).href;
  }
  const q = url && (url.searchParams.get('q') || url.searchParams.get('query') || (url.pathname.match(/\/maps\/place\/([^/@]+)/) || [])[1]);
  if (!q) return null;
  const p = await find(decodeURIComponent(q.replace(/\+/g, ' '))).catch(() => null);
  return p && { ...p, name };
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
    a = pt(req.body?.fromAt, from) || await fromLink(req.body?.fromLink, from) || await find(from);
    b = a && (pt(req.body?.toAt, to) || await fromLink(req.body?.toLink, to) || await find(to));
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
  const t = req.body?.moto ? undefined : await toll(a, b).catch(() => undefined);
  // A light copy of the route line (at most 80 points) so the page can look for R&R stops along it.
  const line = route.geometry?.coordinates || [], step = Math.max(1, Math.ceil(line.length / 80));
  const path = line.filter((_, i) => i % step === 0 || i === line.length - 1).map(([lng, lat]) => [+lat.toFixed(4), +lng.toFixed(4)]);
  res.status(200).json({ km: Math.max(1, Math.round(route.distance / 1000)), mins: Math.round(route.duration / 60), from: a.name, to: b.name, path, ...(t && { tolls: 'toll' in t, ...t }) });
}
