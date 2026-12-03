// Surau Hidup - all tunable settings live here.
export const CONFIG = {
  // Leave empty to run in DEMO mode (sample data, saved only in this browser).
  // The anon key is public by design; Row Level Security + RPC functions protect the data.
  SUPABASE_URL: 'https://ebbpwzcsbqbawsoxcvou.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImViYnB3emNzYnFiYXdzb3hjdm91Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzcyMzksImV4cCI6MjExMTg1MzIzOX0.UiDJc8PjdvR8zXrp40Gnf-UkIk0Pwi9pyi-RgJie0CM',
  // 'anonymous' = no login screen (a silent anonymous session is created on first report; GPS + limits still apply).
  // 'google'    = Google sign-in (needs the Google provider configured in Supabase).
  AUTH: 'anonymous',

  REGION: { name: 'Lembah Klang', center: [3.08, 101.6], zoom: 11 },
  PLACES_JSON: 'data/places_klang_valley.json',

  // Must match the 250 m in supabase/schema.sql (private.require_near).
  REPORT_RADIUS_M: 250,
  LIVE_HOURS: 2,

  // Approximate 1 Ramadhan 1448H - adjust when the official date is announced.
  // Preview Ramadhan mode anytime with ?ramadhan=1
  RAMADHAN: { start: '2027-02-08', end: '2027-03-09' },

  SCORING: {
    // Share of the 0-100 "Nadi" score. Components without data are left out and the rest re-weighted.
    weights: { attendance: 0.5, donation: 0.2, experience: 0.3 },
    // Subuh & Isyak are the truest sign of a living community.
    prayerWeights: { subuh: 1.5, zohor: 1, asar: 1, maghrib: 1, isyak: 1.25, jumaat: 1, terawih: 1.5 },
    // Used when a place has no capacity; attendance = jemaah / capacity so a small surau competes fairly.
    defaultCapacity: { surau: 60, masjid: 400 },
    // Share of the attendance score from consistency across the 5 daily prayers.
    // A prayer counts fully once it is consistencyFullAt (25%) full; unreported prayers count 0.
    // Keeps a place busy only at Jumaat below one that is alive every day.
    consistencyShare: 0.4,
    consistencyFullAt: 0.25,
    // Weekly donation per capacity seat that earns full marks (RM).
    donationFullPerSeat: 5,
    // Minimum reports (last 14 days) before a place enters the leaderboard.
    leaderboardMinReports: 3,
  },

  // Rough KL windows (minutes from midnight), only used to pre-select the prayer in the form.
  PRAYER_WINDOWS: [
    ['subuh', 5 * 60 + 30, 7 * 60 + 30],
    ['zohor', 12 * 60 + 45, 16 * 60 + 15],
    ['asar', 16 * 60 + 15, 19 * 60 + 10],
    ['maghrib', 19 * 60 + 10, 20 * 60 + 30],
    ['isyak', 20 * 60 + 30, 24 * 60],
  ],
  TIMEZONE: 'Asia/Kuala_Lumpur',

  // Free, no key. Fine for a community project; for heavy traffic switch to a hosted tile plan (OSM tile policy).
  TILE_URL: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  TILE_ATTRIBUTION: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  // Below this zoom pins are shown as small dots (less clutter).
  DETAIL_ZOOM: 14,
};
