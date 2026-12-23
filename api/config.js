// Public settings the page needs at startup. The Supabase URL and anon/publishable key are
// meant to be public; row-level security protects the data.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).json({
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    places: Boolean(process.env.GOOGLE_PLACES_KEY),
    photoCheck: Boolean(process.env.ANTHROPIC_API_KEY),
    photoLimit: Number(process.env.PHOTO_CHECKS_PER_MONTH) || 20,
    reminders: Boolean(process.env.RESEND_API_KEY && process.env.CRON_SECRET),
  });
}
