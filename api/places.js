// Workshop search through Google Places API (New) Text Search. The key stays on the server.
// The caller's location is used for this one request and is not logged or stored.
import { getUser } from '../lib/supabase.js';

const FIELDS = 'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.rating,places.userRatingCount,places.currentOpeningHours.openNow,places.businessStatus';
const MALAYSIA = { rectangle: { low: { latitude: 0.8, longitude: 99.6 }, high: { latitude: 7.4, longitude: 119.3 } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const key = process.env.GOOGLE_PLACES_KEY;
  if (!key) return res.status(503).json({ error: 'Workshop search is not set up yet. Use the Google Maps link.' });
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in to search for workshops inside the app.' });

  const { query, lat, lng } = req.body || {};
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return res.status(400).json({ error: 'Say what to search for.' });
  const at = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { latitude: lat, longitude: lng } : null;

  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
    body: JSON.stringify({
      textQuery: q, regionCode: 'my', languageCode: 'en', pageSize: 10,
      ...(at ? { locationBias: { circle: { center: at, radius: 15000 } } } : { locationRestriction: MALAYSIA }),
    }),
  }).catch(() => null);
  const o = r ? await r.json().catch(() => ({})) : {};
  if (!r?.ok) {
    console.error('places', r?.status, o?.error?.status);
    return res.status(r?.status === 429 ? 429 : 502).json({ error: r?.status === 429 ? 'Too many searches. Try again in a minute.' : 'The search failed. Try again, or open Google Maps.' });
  }
  const places = (o.places || []).filter(p => p.businessStatus !== 'CLOSED_PERMANENTLY').map(p => ({
    id: p.id, name: p.displayName?.text || 'Workshop', addr: p.formattedAddress || '', phone: p.nationalPhoneNumber || '',
    rating: p.rating ?? null, count: p.userRatingCount || 0, open: p.currentOpeningHours?.openNow ?? null,
    lat: p.location?.latitude ?? null, lng: p.location?.longitude ?? null,
  }));
  res.status(200).json({ places });
}
