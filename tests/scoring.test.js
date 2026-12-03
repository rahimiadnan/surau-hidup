import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  median, buildStats, nadi, attendanceScore, guessPrayer, klWeekStart, leaderboard, isLive,
} from '../js/scoring.js';

const NOW = new Date('2026-12-03T13:00:00Z'); // 21:00 KL, Thursday

function rep(place_id, prayer, jemaah, extra = {}) {
  return { place_id, prayer, jemaah, female_pct: null, kids: null, vibe: null, hygiene: null, tags: [],
    report_date: '2026-12-03', created_at: '2026-12-03T12:30:00Z', ...extra };
}

test('median resists one fake report', () => {
  assert.equal(median([30, 32, 35, 5000]), 33.5);
  assert.equal(median([]), null);
});

test('packed small surau outscores half-empty big masjid', () => {
  const surau = { id: 1, kind: 'surau', capacity: 50 };
  const masjid = { id: 2, kind: 'masjid', capacity: 2000 };
  const reports = [];
  for (const p of ['subuh', 'zohor', 'asar', 'maghrib', 'isyak']) {
    reports.push(rep(1, p, 45), rep(2, p, 600));
  }
  const stats = buildStats(reports, [], [], NOW);
  assert.ok(nadi(stats.get(1), surau).score > nadi(stats.get(2), masjid).score);
});

test('attendance across all 5 prayers beats Jumaat-only crowd', () => {
  const place = { id: 1, kind: 'masjid', capacity: 400 };
  const daily = buildStats(['subuh', 'zohor', 'asar', 'maghrib', 'isyak'].map((p) => rep(1, p, 200)), [], [], NOW);
  const fridayOnly = buildStats([rep(1, 'jumaat', 400)], [], [], NOW);
  assert.ok(attendanceScore(daily.get(1), place) > attendanceScore(fridayOnly.get(1), place));
});

test('a handful of jemaah at every prayer is still quiet', () => {
  const place = { id: 1, kind: 'surau', capacity: 60 };
  const s = buildStats(['subuh', 'zohor', 'asar', 'maghrib', 'isyak'].map((p) => rep(1, p, 3)), [], [], NOW);
  assert.equal(nadi(s.get(1), place).level, 'quiet');
});

test('ratings without attendance give no score; missing parts are re-weighted', () => {
  const place = { id: 1, kind: 'surau', capacity: null };
  const onlyRatings = buildStats([], [], [{ place_id: 1, rating: 5 }], NOW);
  assert.equal(nadi(onlyRatings.get(1), place).score, null);
  const s = buildStats([rep(1, 'isyak', 60, { vibe: 5, hygiene: 5 })], [], [], NOW).get(1);
  const n = nadi(s, place);
  assert.equal(n.parts.donation, null);
  assert.equal(n.parts.experience, 100);
  // 0.5*att + 0.3*100 over 0.8
  assert.equal(n.score, Math.round((0.5 * n.parts.attendance + 0.3 * 100) / 0.8));
});

test('reports older than 14 days are ignored; donation uses latest week median', () => {
  const old = rep(1, 'subuh', 50, { report_date: '2026-11-01', created_at: '2026-11-01T00:00:00Z' });
  const week = klWeekStart(NOW);
  const s = buildStats([old], [
    { place_id: 1, week_start: week, amount: 100 }, { place_id: 1, week_start: week, amount: 300 },
    { place_id: 1, week_start: week, amount: 99999 },
  ], [], NOW).get(1);
  assert.equal(s.prayers.subuh, undefined);
  assert.equal(s.donation_median, 300);
  assert.equal(s.donation_n, 3);
});

test('KL time helpers', () => {
  assert.equal(klWeekStart(NOW), '2026-11-30'); // Monday
  assert.equal(guessPrayer(NOW), 'isyak');
  assert.equal(guessPrayer(new Date('2026-12-03T22:10:00Z')), 'subuh'); // 06:10 KL Friday
  assert.equal(guessPrayer(new Date('2026-12-04T05:15:00Z')), 'jumaat'); // 13:15 KL Friday
  assert.equal(guessPrayer(NOW, true), 'terawih');
});

test('leaderboard ranks kinds separately and needs minimum reports', () => {
  const places = [{ id: 1, kind: 'surau', capacity: 40 }, { id: 2, kind: 'surau', capacity: 40 },
    { id: 3, kind: 'masjid', capacity: 500 }];
  const reports = [rep(1, 'subuh', 30), rep(1, 'isyak', 35), rep(1, 'maghrib', 40),
    rep(2, 'subuh', 5), rep(3, 'jumaat', 500), rep(3, 'isyak', 100), rep(3, 'subuh', 50)];
  const stats = buildStats(reports, [], [], NOW);
  assert.deepEqual(leaderboard(places, stats, 'surau').map((x) => x.place.id), [1]);
  assert.deepEqual(leaderboard(places, stats, 'masjid').map((x) => x.place.id), [3]);
  assert.ok(isLive(stats.get(1), NOW));
});
