// Data layer. Two interchangeable backends:
//  * live - Supabase (shared database, Google login, realtime)
//  * demo - sample data + this browser's localStorage (used when config.js has no Supabase keys)
import { CONFIG } from './config.js';
import { buildStats, klDate, klWeekStart, distanceM, DAILY_PRAYERS } from './scoring.js';

const KNOWN_ERRORS = ['LOGIN_REQUIRED', 'TOO_FAR', 'ALREADY_REPORTED', 'DAILY_LIMIT', 'PLACE_NOT_FOUND',
  'DUPLICATE_NEARBY', 'BAD_AMOUNT'];

function codeOf(err) {
  const msg = `${err?.message || err || ''}`;
  return KNOWN_ERRORS.find((c) => msg.includes(c)) || 'GENERIC';
}

// Where did this visitor come from? (?utm_source=..., Facebook click id, or the referrer site)
export function visitSource(search = location.search, referrer = document.referrer) {
  const q = new URLSearchParams(search);
  if (q.get('utm_source')) return q.get('utm_source').toLowerCase();
  if (q.has('fbclid')) return 'facebook';
  let host = '';
  try { host = new URL(referrer).hostname.replace(/^www\./, ''); } catch { return 'direct'; }
  if (!host || host === location.hostname) return 'direct';
  for (const [name, re] of [['facebook', /facebook|fb\.com|fb\.me/], ['whatsapp', /whatsapp|wa\.me/],
    ['instagram', /instagram/], ['twitter', /^t\.co$|twitter|x\.com/], ['google', /google\./], ['tiktok', /tiktok/]]) {
    if (re.test(host)) return name;
  }
  return host;
}

class BaseStore {
  constructor() {
    this.places = [];
    this.stats = new Map();
    this.recent = [];
    this.user = null;
    this.listeners = new Set();
  }
  onChange(cb) { this.listeners.add(cb); }
  emit(what) { for (const cb of this.listeners) cb(what); }
  placeById(id) { return this.places.find((p) => p.id === id); }
}

// ============================================================ Supabase
class LiveStore extends BaseStore {
  mode = 'live';

  async init() {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    this.sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
    const { data: { session } } = await this.sb.auth.getSession();
    this.setUser(session?.user);
    this.sb.auth.onAuthStateChange((_e, s) => { this.setUser(s?.user); this.emit('user'); });

    this.places = await this.fetchAll('places', 'id,name,kind,lat,lng,capacity');
    this.logVisit();
    await Promise.all([this.loadStats(), this.loadRecent()]);

    let timer = null;
    this.sb.channel('reports')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reports' }, (payload) => {
        const r = payload.new;
        this.recent.unshift({ place_id: r.place_id, prayer: r.prayer, jemaah: r.jemaah, created_at: r.created_at });
        this.recent = this.recent.slice(0, 50);
        this.emit('recent');
        clearTimeout(timer);
        timer = setTimeout(() => this.loadStats().then(() => this.emit('stats')), 1500);
      })
      .subscribe();
  }

  // Anonymous visit counter: random id per browser, counted once per day by the server. Never blocks the app.
  logVisit() {
    try {
      let vid = localStorage.getItem('surau_hidup_vid');
      if (!vid) { vid = crypto.randomUUID(); localStorage.setItem('surau_hidup_vid', vid); }
      this.sb.rpc('log_visit', { p_visitor: vid, p_source: visitSource() }).then(() => {}, () => {});
    } catch { /* storage disabled - skip */ }
  }

  setUser(u) {
    this.user = u ? {
      id: u.id,
      anonymous: !!u.is_anonymous,
      name: u.user_metadata?.full_name || u.user_metadata?.name || u.email || 'Jemaah',
    } : null;
  }

  async fetchAll(table, columns, orderBy = 'id') {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.sb.from(table).select(columns).order(orderBy).range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }

  async loadStats() {
    const rows = await this.fetchAll('place_stats', '*', 'place_id');
    const num = (v) => (v == null ? null : Number(v));
    for (const r of rows) {
      for (const k of ['vibe', 'hygiene', 'donation_median', 'review_rating']) r[k] = num(r[k]);
      r.prayers = r.prayers || {};
    }
    this.stats = new Map(rows.map((r) => [r.place_id, r]));
  }

  async loadRecent() {
    const { data, error } = await this.sb.from('recent_reports').select('*');
    if (!error) this.recent = data;
  }

  async signIn() {
    if (CONFIG.AUTH === 'anonymous') {
      const { data, error } = await this.sb.auth.signInAnonymously();
      if (error) throw new Error(codeOf(error));
      this.setUser(data.user);
      this.emit('user');
      return;
    }
    await this.sb.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo: location.origin + location.pathname },
    });
  }

  async signOut() { await this.sb.auth.signOut(); }

  async rpc(fn, args) {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw new Error(codeOf(error));
    return data;
  }

  async submitReport(r) {
    await this.rpc('submit_report', {
      p_place_id: r.place_id, p_prayer: r.prayer, p_jemaah: r.jemaah, p_female_pct: r.female_pct,
      p_kids: r.kids, p_vibe: r.vibe, p_hygiene: r.hygiene, p_tags: r.tags, p_lat: r.lat, p_lng: r.lng,
      p_donation: r.donation,
    });
    await this.loadStats();
    this.emit('stats');
  }

  async reviews(placeId) {
    const { data, error } = await this.sb.from('reviews').select('author_name,rating,body,updated_at')
      .eq('place_id', placeId).order('updated_at', { ascending: false }).limit(50);
    if (error) throw new Error(codeOf(error));
    return data;
  }

  async addReview(placeId, rating, body) {
    await this.rpc('add_review', { p_place_id: placeId, p_rating: rating, p_body: body });
    await this.loadStats();
    this.emit('stats');
  }

  async addPlace(p) {
    const id = await this.rpc('add_place', {
      p_name: p.name, p_kind: p.kind, p_lat: p.lat, p_lng: p.lng, p_capacity: p.capacity,
    });
    this.places.push({ id, name: p.name, kind: p.kind, lat: p.lat, lng: p.lng, capacity: p.capacity });
    this.emit('places');
    return id;
  }
}

// ============================================================ Demo
const LS_KEY = 'surau_hidup_demo_v1';
const HOUR = 3600000;
const PRAYER_HOURS = { subuh: 6, zohor: 13.5, asar: 17, maghrib: 19.5, isyak: 21, jumaat: 13.3 };
const TAGS = ['clean_toilet', 'cool', 'friendly', 'kids_friendly', 'parking', 'kuliah'];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

class DemoStore extends BaseStore {
  mode = 'demo';

  async init() {
    const res = await fetch(CONFIG.PLACES_JSON);
    const seed = await res.json();
    this.saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null') ||
      { reports: [], donations: [], reviews: [], places: [], keys: [], user: null };
    this.places = [...seed.map((p, i) => ({ id: i + 1, ...p })), ...this.saved.places];
    this.user = this.saved.user;
    this.synthetic = this.generate(new Date());
    this.recompute();
    this.recent = [...this.saved.reports, ...this.synthetic.reports]
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 50);
    setInterval(() => this.simulate(), 18000);
  }

  persist() { localStorage.setItem(LS_KEY, JSON.stringify(this.saved)); }

  recompute() {
    this.stats = buildStats([...this.synthetic.reports, ...this.saved.reports],
      [...this.synthetic.donations, ...this.saved.donations],
      [...this.synthetic.reviews, ...this.saved.reviews]);
  }

  // Deterministic sample activity so the map tells a story: some small surau are packed.
  generate(now) {
    const reports = [];
    const donations = [];
    const reviews = [];
    const names = ['Ahmad R.', 'Siti N.', 'Hafiz M.', 'Nurul A.', 'Faizal K.', 'Aisyah Z.'];
    const texts = [
      'Jemaah ramai walaupun Subuh. Imam muda suara sedap.',
      'Bersih dan sejuk. Ada kopi lepas Isyak!',
      'Ramah dengan budak-budak, anak saya suka.',
      'Parking agak susah waktu Jumaat.',
      'Kuliah Maghrib setiap Selasa, sangat bermanfaat.',
    ];
    const days = [];
    for (let day = 13; day >= 0; day--) {
      const iso = klDate(new Date(now.getTime() - day * 24 * HOUR));
      days.push({ iso, dayStart: new Date(`${iso}T00:00:00+08:00`).getTime(), isFri: new Date(`${iso}T00:00:00Z`).getUTCDay() === 5 });
    }
    for (const p of this.places) {
      const r = rng(p.id * 7919);
      if (r() > 0.45) continue;
      const cap = p.capacity || (p.kind === 'masjid' ? 400 : 60);
      const vitality = p.kind === 'surau' && r() < 0.3 ? 0.75 + r() * 0.35 : 0.04 + r() * 0.5;
      for (const { iso, dayStart, isFri } of days) {
        for (const prayer of [...DAILY_PRAYERS, 'jumaat']) {
          if (prayer === 'jumaat' && !isFri) continue;
          if (prayer === 'zohor' && isFri) continue;
          if (r() > 0.25 + vitality * 0.4) continue;
          const at = dayStart + PRAYER_HOURS[prayer] * HOUR + r() * HOUR;
          if (at > now.getTime()) continue;
          const boost = { subuh: 0.55, zohor: 0.45, asar: 0.5, maghrib: 1, isyak: 0.85, jumaat: 2.2 }[prayer];
          reports.push({
            place_id: p.id, prayer, report_date: iso, created_at: new Date(at).toISOString(),
            jemaah: Math.max(2, Math.round(cap * vitality * boost * (0.75 + r() * 0.5))),
            female_pct: prayer === 'jumaat' ? null : Math.round(10 + r() * 30),
            kids: Math.round(r() * cap * 0.08 * vitality),
            vibe: Math.min(5, Math.max(1, Math.round(2 + vitality * 3 + (r() - 0.5)))),
            hygiene: Math.min(5, Math.max(1, Math.round(2.5 + vitality * 2.5 + (r() - 0.5)))),
            tags: TAGS.filter(() => r() < 0.15 + vitality * 0.2),
          });
        }
      }
      if (r() < 0.6) {
        const amt = Math.round(cap * (1 + vitality * 6) * (0.7 + r() * 0.6) / 10) * 10;
        donations.push({ place_id: p.id, week_start: klWeekStart(now), amount: amt });
      }
      const nrev = Math.floor(r() * 4);
      for (let i = 0; i < nrev; i++) {
        reviews.push({ place_id: p.id, author_name: names[Math.floor(r() * names.length)],
          rating: Math.min(5, Math.max(2, Math.round(3 + vitality * 2 + (r() - 0.6)))),
          body: texts[Math.floor(r() * texts.length)],
          updated_at: new Date(now.getTime() - r() * 20 * 24 * HOUR).toISOString() });
      }
    }
    return { reports, donations, reviews };
  }

  simulate() {
    const active = [...this.stats.keys()];
    if (!active.length || document.hidden) return;
    const id = active[Math.floor(Math.random() * active.length)];
    const p = this.placeById(id);
    const prayers = Object.keys(this.stats.get(id).prayers || {});
    const prayer = prayers[Math.floor(Math.random() * prayers.length)] || 'isyak';
    const now = new Date();
    const r = { place_id: id, prayer, report_date: klDate(now), created_at: now.toISOString(),
      jemaah: Math.max(3, Math.round((this.stats.get(id).prayers?.[prayer]?.median || 20) * (0.8 + Math.random() * 0.4))),
      female_pct: 20, kids: 2, vibe: 4, hygiene: 4, tags: [] };
    this.synthetic.reports.push(r);
    this.recent.unshift(r);
    this.recent = this.recent.slice(0, 50);
    this.recompute();
    this.emit('recent');
    this.emit('stats');
    if (p) this.emit('pulse:' + id);
  }

  async signIn() {
    this.user = this.saved.user = { id: 'demo', name: 'Jemaah Demo' };
    this.persist();
    this.emit('user');
  }

  async signOut() {
    this.user = this.saved.user = null;
    this.persist();
    this.emit('user');
  }

  async submitReport(r) {
    if (!this.user) throw new Error('LOGIN_REQUIRED');
    const p = this.placeById(r.place_id);
    if (!p) throw new Error('PLACE_NOT_FOUND');
    // Demo only checks distance when a GPS fix exists (so it can be tried from anywhere).
    if (r.lat != null && distanceM(r.lat, r.lng, p.lat, p.lng) > CONFIG.REPORT_RADIUS_M &&
        !new URLSearchParams(location.search).has('anywhere')) throw new Error('TOO_FAR');
    const now = new Date();
    const key = `${r.place_id}|${r.prayer}|${klDate(now)}`;
    if (this.saved.keys.includes(key)) throw new Error('ALREADY_REPORTED');
    this.saved.keys.push(key);
    const row = { place_id: r.place_id, prayer: r.prayer, jemaah: r.jemaah, female_pct: r.female_pct,
      kids: r.kids, vibe: r.vibe, hygiene: r.hygiene, tags: r.tags || [], report_date: klDate(now),
      created_at: now.toISOString() };
    this.saved.reports.push(row);
    if (r.donation != null) {
      const week = klWeekStart(now);
      this.saved.donations = this.saved.donations.filter((d) => !(d.place_id === r.place_id && d.week_start === week));
      this.saved.donations.push({ place_id: r.place_id, week_start: week, amount: r.donation });
    }
    this.persist();
    this.recent.unshift(row);
    this.recompute();
    this.emit('recent');
    this.emit('stats');
  }

  async reviews(placeId) {
    return [...this.saved.reviews, ...this.synthetic.reviews]
      .filter((r) => r.place_id === placeId)
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  }

  async addReview(placeId, rating, body) {
    if (!this.user) throw new Error('LOGIN_REQUIRED');
    this.saved.reviews = this.saved.reviews.filter((r) => !(r.place_id === placeId && r.mine));
    this.saved.reviews.push({ place_id: placeId, author_name: 'Jemaah D.', rating, body: body?.trim() || null,
      updated_at: new Date().toISOString(), mine: true });
    this.persist();
    this.recompute();
    this.emit('stats');
  }

  async addPlace(p) {
    if (!this.user) throw new Error('LOGIN_REQUIRED');
    if (this.places.some((q) => distanceM(q.lat, q.lng, p.lat, p.lng) < 30)) throw new Error('DUPLICATE_NEARBY');
    const place = { id: 100000 + this.saved.places.length, ...p };
    this.saved.places.push(place);
    this.places.push(place);
    this.persist();
    this.emit('places');
    return place.id;
  }
}

export async function createStore() {
  const store = CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY ? new LiveStore() : new DemoStore();
  await store.init();
  return store;
}
