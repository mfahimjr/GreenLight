// Daily reminder emails, run by Vercel Cron (vercel.json). The page keeps a list of upcoming dates in
// each user's `remind` row; this sends one email per user when an item is 30, 14, 7 or 1 day away, or today.
// The database function reminder_list() only answers to the cron secret, so no service-role key is needed.
import { configured, rpc } from '../lib/supabase.js';

const DAYS = [30, 14, 7, 1, 0];
const APP = process.env.APP_URL || 'https://' + (process.env.VERCEL_PROJECT_PRODUCTION_URL || 'greenlight-six-lemon.vercel.app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
const fd = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Not allowed.' });
  const key = process.env.RESEND_API_KEY;
  if (!key || !configured()) return res.status(503).json({ error: 'Reminders are not set up.' });

  const r = await rpc('reminder_list', { key: secret });
  if (!r.ok) { console.error('reminders list', r.status); return res.status(502).json({ error: 'Could not read reminders.' }); }
  const users = await r.json();

  // Today in Malaysia (UTC+8), as YYYY-MM-DD.
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const left = d => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
  let sent = 0, failed = 0;
  for (const u of users) {
    const items = (u.remind?.items || []).filter(i => typeof i?.date === 'string' && DAYS.includes(left(i.date))).sort((a, b) => a.date.localeCompare(b.date));
    if (!u.email || !items.length) continue;
    // Older accounts still have a `car` row; newer ones put the vehicle name in each item when there is more than one.
    const car = u.car?.name ? ' for ' + u.car.name : '';
    const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#17191c">
<p style="margin:0 0 12px"><b style="color:#025314">GreenLight</b> reminder${esc(car)}:</p>
<ul style="margin:0 0 16px;padding-left:20px">${items.map(i => `<li>${esc(i.what)} <b>${when(left(i.date))}</b>, ${fd(i.date)}</li>`).join('')}</ul>
<p style="margin:0 0 16px"><a href="${APP}" style="background:#9de011;color:#17191c;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">Open GreenLight</a></p>
<p style="margin:0;color:#5a5e64;font-size:13px">You get this because email reminders are on. Turn them off in GreenLight: Settings, Email reminders.</p></div>`;
    const s = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.REMINDER_FROM || 'GreenLight <onboarding@resend.dev>',
        to: [u.email],
        subject: items.length === 1 ? `GreenLight: ${items[0].what} ${when(left(items[0].date))}` : `GreenLight: ${items.length} reminders${car}`,
        html,
      }),
    }).catch(() => null);
    if (s?.ok) sent++; else { failed++; console.error('reminders send', s?.status); }
    await new Promise(t => setTimeout(t, 600)); // Resend's free plan allows 2 emails a second.
  }
  res.status(200).json({ users: users.length, sent, failed });
}
