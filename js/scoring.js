// Pure scoring / time helpers (no DOM). Tested by tests/scoring.test.js.
import { CONFIG } from './config.js';

export const DAILY_PRAYERS = ['subuh', 'zohor', 'asar', 'maghrib', 'isyak'];
export const ALL_PRAYERS = [...DAILY_PRAYERS, 'jumaat', 'terawih'];

const DAY_MS = 86400000;

export function median(values) {
  const v = values.filter((x) => x !== null && x !== undefined && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function avg(values) {
  const v = values.filter((x) => x !== null && x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function distanceM(lat1, lng1, lat2, lng2) {
  const k = Math.PI / 180;
  const dLat = (lat2 - lat1) * k;
  const dLng = (lng2 - lng1) * k;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * k) * Math.cos(lat2 * k) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// --- Kuala Lumpur local time -------------------------------------------------
// Creating Intl.DateTimeFormat is expensive - build once.
let klFormatter;
function klParts(date) {
  klFormatter ||= new Intl.DateTimeFormat('en-CA', {
    timeZone: CONFIG.TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  });
  const parts = klFormatter.formatToParts(date);
  const o = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, minutes: +o.hour * 60 + +o.minute, weekday: o.weekday };
}

export const klDate = (date = new Date()) => klParts(date).date;

export function klWeekStart(date = new Date()) {
  const d = new Date(`${klDate(date)}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(d.getTime() - dow * DAY_MS).toISOString().slice(0, 10);
}

function addDays(isoDate, n) {
  return new Date(new Date(`${isoDate}T00:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

export function isRamadhan(date = new Date(), force = false) {
  if (force) return true;
  const d = klDate(date);
  return d >= CONFIG.RAMADHAN.start && d <= CONFIG.RAMADHAN.end;
}

export function daysUntilRamadhan(date = new Date()) {
  const ms = new Date(`${CONFIG.RAMADHAN.start}T00:00:00Z`) - new Date(`${klDate(date)}T00:00:00Z`);
  return Math.round(ms / DAY_MS);
}

// Best guess of the prayer just performed (pre-selects the report form).
export function guessPrayer(date = new Date(), ramadhan = false) {
  const { minutes, weekday } = klParts(date);
  if (weekday === 'Fri' && minutes >= 12 * 60 + 30 && minutes < 15 * 60) return 'jumaat';
  if (ramadhan && minutes >= 21 * 60 && minutes < 23 * 60 + 30) return 'terawih';
  for (const [name, from, to] of CONFIG.PRAYER_WINDOWS) if (minutes >= from && minutes < to) return name;
  return minutes < 5 * 60 + 30 ? 'isyak' : 'zohor';
}

// --- Aggregation (mirror of the SQL view public.place_stats, used in demo mode) ---
export function buildStats(reports, donations = [], reviews = [], now = new Date()) {
  const today = klDate(now);
  const from14 = addDays(today, -14);
  const t28 = now.getTime() - 28 * DAY_MS;
  const fromWeek = addDays(klWeekStart(now), -7);
  const out = new Map();
  const get = (id) => {
    if (!out.has(id)) {
      out.set(id, { place_id: id, prayers: {}, last_at: null, report_n: 0, vibe: null, hygiene: null,
        rating_n: 0, tags: {}, donation_week: null, donation_median: null, donation_n: 0,
        review_rating: null, review_n: 0 });
    }
    return out.get(id);
  };

  const byPrayer = new Map();
  const recent = new Map();
  for (const r of reports) {
    const ts = new Date(r.created_at).getTime();
    if (r.report_date >= from14) {
      const key = `${r.place_id}|${r.prayer}`;
      if (!byPrayer.has(key)) byPrayer.set(key, []);
      byPrayer.get(key).push(r);
    }
    if (ts > t28) {
      if (!recent.has(r.place_id)) recent.set(r.place_id, []);
      recent.get(r.place_id).push(r);
    }
  }
  for (const [key, rows] of byPrayer) {
    const [id, prayer] = key.split('|');
    const s = get(isNaN(+id) ? id : +id);
    const lastAt = rows.reduce((m, r) => (r.created_at > m ? r.created_at : m), rows[0].created_at);
    const fem = avg(rows.map((r) => r.female_pct));
    const kids = avg(rows.map((r) => r.kids));
    s.prayers[prayer] = {
      n: rows.length, median: median(rows.map((r) => r.jemaah)),
      female_pct: fem === null ? null : Math.round(fem),
      kids: kids === null ? null : Math.round(kids * 10) / 10, last_at: lastAt,
    };
    s.report_n += rows.length;
    if (!s.last_at || lastAt > s.last_at) s.last_at = lastAt;
  }
  for (const [id, rows] of recent) {
    const s = get(id);
    s.vibe = avg(rows.map((r) => r.vibe));
    s.hygiene = avg(rows.map((r) => r.hygiene));
    s.rating_n = rows.filter((r) => r.vibe || r.hygiene).length;
    for (const r of rows) for (const t of r.tags || []) s.tags[t] = (s.tags[t] || 0) + 1;
  }
  const weeks = new Map();
  for (const d of donations) {
    if (d.week_start < fromWeek) continue;
    const key = `${d.place_id}|${d.week_start}`;
    if (!weeks.has(key)) weeks.set(key, { id: d.place_id, week: d.week_start, amounts: [] });
    weeks.get(key).amounts.push(+d.amount);
  }
  for (const w of weeks.values()) {
    const s = get(w.id);
    if (!s.donation_week || w.week > s.donation_week) {
      s.donation_week = w.week;
      s.donation_median = median(w.amounts);
      s.donation_n = w.amounts.length;
    }
  }
  const rv = new Map();
  for (const r of reviews) {
    if (!rv.has(r.place_id)) rv.set(r.place_id, []);
    rv.get(r.place_id).push(r.rating);
  }
  for (const [id, ratings] of rv) {
    const s = get(id);
    s.review_rating = avg(ratings);
    s.review_n = ratings.length;
  }
  return out;
}

// --- Nadi (pulse) score -----------------------------------------------------
export function capacityOf(place, cfg = CONFIG.SCORING) {
  return place.capacity || cfg.defaultCapacity[place.kind] || 100;
}

export function attendanceScore(stats, place, cfg = CONFIG.SCORING) {
  const prayers = stats?.prayers || {};
  const cap = capacityOf(place, cfg);
  let sum = 0;
  let wsum = 0;
  for (const [prayer, p] of Object.entries(prayers)) {
    if (p.median == null) continue;
    const w = cfg.prayerWeights[prayer] ?? 1;
    sum += w * Math.min(p.median / cap, 1);
    wsum += w;
  }
  if (!wsum) return null;
  // Consistency: a surau alive at all 5 prayers beats one only busy at Jumaat.
  const coverage = DAILY_PRAYERS.reduce((acc, p) => {
    const m = prayers[p]?.median;
    return acc + (m == null ? 0 : Math.min(m / cap / cfg.consistencyFullAt, 1));
  }, 0) / DAILY_PRAYERS.length;
  const c = cfg.consistencyShare;
  return Math.round(100 * ((1 - c) * (sum / wsum) + c * coverage));
}

export function donationScore(stats, place, cfg = CONFIG.SCORING) {
  if (stats?.donation_median == null) return null;
  const full = capacityOf(place, cfg) * cfg.donationFullPerSeat;
  return Math.round(100 * Math.min(stats.donation_median / full, 1));
}

export function experienceScore(stats) {
  const vals = [stats?.vibe, stats?.hygiene].filter((v) => v != null);
  if (!vals.length) return null;
  return Math.round(((avg(vals) - 1) / 4) * 100);
}

export function levelOf(score) {
  if (score == null) return 'sleeping';
  if (score >= 65) return 'thriving';
  if (score >= 35) return 'alive';
  return 'quiet';
}

export function nadi(stats, place, cfg = CONFIG.SCORING) {
  const parts = {
    attendance: attendanceScore(stats, place, cfg),
    donation: donationScore(stats, place, cfg),
    experience: experienceScore(stats),
  };
  let sum = 0;
  let wsum = 0;
  for (const [k, v] of Object.entries(parts)) {
    if (v == null) continue;
    sum += cfg.weights[k] * v;
    wsum += cfg.weights[k];
  }
  // Without attendance there is no real pulse - ratings alone must not rank a place.
  const score = parts.attendance == null || !wsum ? null : Math.round(sum / wsum);
  return { score, level: levelOf(score), parts };
}

export function isLive(stats, now = new Date(), hours = CONFIG.LIVE_HOURS) {
  return !!stats?.last_at && now - new Date(stats.last_at) < hours * 3600000;
}

export function leaderboard(places, statsMap, kind, cfg = CONFIG.SCORING) {
  return places
    .filter((p) => p.kind === kind)
    .map((p) => ({ place: p, stats: statsMap.get(p.id), ...nadi(statsMap.get(p.id), p, cfg) }))
    .filter((x) => x.score != null && (x.stats?.report_n || 0) >= cfg.leaderboardMinReports)
    .sort((a, b) => b.score - a.score || b.stats.report_n - a.stats.report_n);
}
