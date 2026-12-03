import { CONFIG } from './config.js';
import { t, getLang, setLang } from './i18n.js';
import { createStore } from './store.js';
import {
  nadi, isLive, leaderboard, guessPrayer, isRamadhan, daysUntilRamadhan, distanceM, capacityOf, DAILY_PRAYERS,
} from './scoring.js';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const RAMADHAN = isRamadhan(new Date(), params.get('ramadhan') === '1');
const BASE_TAGS = ['clean_toilet', 'cool', 'friendly', 'kids_friendly', 'parking', 'oku', 'kuliah'];
const RAMADHAN_TAGS = ['moreh', 'iftar', 'tadarus', 'bubur_lambuk'];
const fmt = (n, d = 0) => (n == null ? t('noData') : Number(n).toLocaleString(getLang() === 'en' ? 'en-MY' : 'ms-MY', { maximumFractionDigits: d }));

let store;
let map;
let layer;
let userDot;
let filter = 'all';
let selectedId = null;

// ------------------------------------------------------------------ boot
async function init() {
  setLang(getLang());
  applyStaticText();
  map = L.map('map', { zoomControl: false }).setView(CONFIG.REGION.center, CONFIG.REGION.zoom);
  L.tileLayer(CONFIG.TILE_URL, { attribution: CONFIG.TILE_ATTRIBUTION, maxZoom: 19, className: 'tiles' }).addTo(map);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on('click', () => closeSheet());
  // Only pins in (and a bit around) the visible area are drawn - keeps 1000+ places smooth on phones.
  let moveTimer;
  map.on('moveend', () => { clearTimeout(moveTimer); moveTimer = setTimeout(renderMarkers, 80); });

  try {
    store = await createStore();
  } catch (e) {
    console.error(e);
    toast(t('GENERIC'));
    return;
  }
  store.onChange((what) => {
    if (what === 'stats' || what === 'places') {
      renderMarkers();
      // don't wipe a review being typed
      if (selectedId != null && !$('#sheet textarea')?.value) renderSheet(selectedId, true);
    } else if (what === 'recent') renderTicker();
    else if (what === 'user') renderAccount();
    else if (what.startsWith('pulse:')) flash(+what.slice(6));
  });
  renderMarkers();
  renderTicker();
  renderAccount();
  renderBanner();
  bindUi();
  const m = location.hash.match(/place=(\d+)/);
  if (m && store.placeById(+m[1])) openPlace(+m[1], true);
  setInterval(renderTicker, 60000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}

function applyStaticText() {
  $('#search').placeholder = t('search');
  $('#fabPray span').textContent = t('iPrayed');
  $('#langBtn').textContent = getLang() === 'ms' ? 'EN' : 'BM';
  for (const c of $$('.chip')) c.textContent = t(c.dataset.filter);
  $('#tagline').textContent = t('tagline');
}

function bindUi() {
  for (const c of $$('.chip')) {
    c.onclick = () => {
      filter = c.dataset.filter;
      $$('.chip').forEach((x) => x.classList.toggle('on', x === c));
      renderMarkers();
    };
  }
  $('#langBtn').onclick = () => {
    setLang(getLang() === 'ms' ? 'en' : 'ms');
    applyStaticText();
    renderAccount();
    renderBanner();
    renderTicker();
    if (selectedId != null) renderSheet(selectedId);
  };
  $('#search').oninput = renderSearch;
  $('#search').onfocus = renderSearch;
  document.addEventListener('click', (e) => { if (!e.target.closest('.searchbox')) $('#results').hidden = true; });
  $('#fabPray').onclick = startPrayedFlow;
  $('#btnLocate').onclick = locateMe;
  $('#btnBoard').onclick = openLeaderboard;
  $('#menuBtn').onclick = openMenu;
  $('#ticker').onclick = openFeed;
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!$('#modal').hidden) closeModal(); else closeSheet(); }
  });
}

// ------------------------------------------------------------------ map
function visible(p) {
  const s = store.stats.get(p.id);
  if (filter === 'surau' || filter === 'masjid') return p.kind === filter;
  if (filter === 'live') return isLive(s);
  if (filter === 'top') return nadi(s, p).level === 'thriving';
  return true;
}

function renderMarkers() {
  layer.clearLayers();
  const detail = map.getZoom() >= CONFIG.DETAIL_ZOOM;
  const bounds = map.getBounds().pad(0.25);
  for (const p of store.places) {
    if (!visible(p) || (p.id !== selectedId && !bounds.contains([p.lat, p.lng]))) continue;
    const s = store.stats.get(p.id);
    const n = nadi(s, p);
    const live = isLive(s);
    const mini = !detail && p.id !== selectedId;
    const size = mini ? (p.kind === 'masjid' ? 18 : 14) : p.kind === 'masjid' ? 40 : 32;
    const icon = L.divIcon({
      className: 'pin-wrap',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      html: `<div class="pin ${p.kind} lvl-${n.level}${live ? ' live' : ''}${mini ? ' mini' : ''}${p.id === selectedId ? ' sel' : ''}" data-id="${p.id}">
        <span>${mini ? '' : n.score ?? (p.kind === 'masjid' ? '🕌' : '')}</span></div>`,
    });
    L.marker([p.lat, p.lng], { icon, title: p.name, riseOnHover: true, zIndexOffset: (n.score ?? -50) * 10 })
      .on('click', (e) => { L.DomEvent.stopPropagation(e); openPlace(p.id); })
      .addTo(layer);
  }
}

function flash(id) {
  const el = document.querySelector(`.pin[data-id="${id}"]`);
  if (!el) return;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}

// ------------------------------------------------------------------ search
function renderSearch() {
  const q = $('#search').value.trim().toLowerCase();
  const box = $('#results');
  if (q.length < 2) { box.hidden = true; return; }
  const hits = store.places.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  box.innerHTML = hits.map((p) => {
    const n = nadi(store.stats.get(p.id), p);
    return `<button class="result" data-id="${p.id}"><span class="dot lvl-${n.level}"></span>
      <span class="rname">${esc(p.name)}</span><span class="rkind">${t(p.kind)}</span></button>`;
  }).join('') || `<div class="result muted">–</div>`;
  box.hidden = false;
  for (const b of $$('.result[data-id]', box)) {
    b.onclick = () => { box.hidden = true; $('#search').value = ''; openPlace(+b.dataset.id, true); };
  }
}

// ------------------------------------------------------------------ place sheet
function openPlace(id, fly = false) {
  selectedId = id;
  const p = store.placeById(id);
  if (fly) {
    // keep the pin visible above the bottom sheet (mobile) / beside the side panel (desktop)
    const z = Math.max(map.getZoom(), 16);
    const desktop = window.innerWidth >= 900;
    const offset = desktop ? L.point(-220, 0) : L.point(0, window.innerHeight * 0.28);
    map.flyTo(map.unproject(map.project([p.lat, p.lng], z).add(offset), z), z, { duration: 0.6 });
  }
  history.replaceState(null, '', `#place=${id}`);
  document.body.classList.add('sheet-open');
  renderSheet(id);
  renderMarkers();
}

function closeSheet() {
  if (selectedId == null) return;
  selectedId = null;
  $('#sheet').classList.remove('open', 'full');
  document.body.classList.remove('sheet-open');
  history.replaceState(null, '', location.pathname + location.search);
  renderMarkers();
}

function bar(label, v) {
  return `<div class="bar"><div class="bar-l">${label}</div>
    <div class="bar-t"><div class="bar-f" style="width:${v ?? 0}%"></div></div>
    <div class="bar-v">${v ?? t('noData')}</div></div>`;
}

function stars(v) {
  if (v == null) return t('noData');
  return `<span class="gold">★</span> ${fmt(v, 1)}`;
}

function timeAgo(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 2) return t('justNow');
  if (min < 60) return t('minAgo', { n: min });
  if (min < 48 * 60) return t('hourAgo', { n: Math.round(min / 60) });
  return t('dayAgo', { n: Math.round(min / 1440) });
}

function renderSheet(id, keepScroll = false) {
  const p = store.placeById(id);
  const s = store.stats.get(id) || {};
  const n = nadi(s, p);
  const live = isLive(s);
  const prayers = [...DAILY_PRAYERS, 'jumaat', ...(RAMADHAN || s.prayers?.terawih ? ['terawih'] : [])];
  const tags = Object.entries(s.tags || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const sheet = $('#sheet');
  const scroll = sheet.scrollTop;
  sheet.innerHTML = `
    <div class="handle" id="handle"></div>
    <button class="icon-btn close" id="sheetClose" aria-label="close">✕</button>
    <div class="sheet-head">
      <div class="head-txt">
        <div class="badges"><span class="badge ${p.kind}">${t(p.kind)}</span>
          ${live ? `<span class="badge live"><i></i>LIVE</span>` : ''}
          <span class="badge lvl-${n.level}">${t(n.level)}</span></div>
        <h2>${esc(p.name)}</h2>
        <div class="muted small">${fmt(s.report_n || 0)} ${t('reports')} · ${t('capacity')} ${fmt(capacityOf(p))}${p.capacity ? '' : ` (${t('capacityUnknown')})`}${s.last_at ? ` · ${timeAgo(s.last_at)}` : ''}</div>
      </div>
      <div class="ring lvl-${n.level}" style="--v:${n.score ?? 0}"><b>${n.score ?? '–'}</b><small>${t('nadi')}</small></div>
    </div>
    <div class="actions">
      <button class="btn primary" id="btnReport">🤲 ${t('iPrayedHere')}</button>
      <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}">🧭 ${t('directions')}</a>
      <button class="btn" id="btnShare">↗ ${t('share')}</button>
    </div>
    <div class="card">
      ${bar(t('attendance'), n.parts.attendance)}${bar(t('donation'), n.parts.donation)}${bar(t('experience'), n.parts.experience)}
    </div>
    <h3>${t('prayers')}</h3>
    <div class="prayer-grid">${prayers.map((k) => {
      const x = s.prayers?.[k];
      return `<div class="ptile${x ? '' : ' empty'}"><div class="pname">${t(k)}</div>
        <div class="pnum">${x ? fmt(x.median) : t('noData')}</div>
        <div class="pmeta">${x ? `${x.female_pct != null ? `♀ ${x.female_pct}%` : ''}${x.kids != null ? ` · 👶 ${fmt(x.kids)}` : ''}` : '&nbsp;'}</div></div>`;
    }).join('')}</div>
    <div class="card row">
      <div>💰</div>
      <div>${s.donation_median != null
        ? `<b>RM ${fmt(s.donation_median)}</b><div class="muted small">${t('donationWeek')} · ${s.donation_n} ${t('reports')}</div>`
        : `<span class="muted">${t('donationNone')}</span>`}</div>
    </div>
    <div class="card row two">
      <div><div class="muted small">${t('vibe')}</div>${stars(s.vibe)}</div>
      <div><div class="muted small">${t('hygiene')}</div>${stars(s.hygiene)}</div>
    </div>
    ${tags.length ? `<div class="tags">${tags.map(([k, c]) => `<span class="tag">${t(k)} <small>${c}</small></span>`).join('')}</div>` : ''}
    <h3>${t('reviews')} ${s.review_n ? `<span class="muted small">${stars(s.review_rating)} (${s.review_n})</span>` : ''}</h3>
    <div id="reviewForm"></div>
    <div id="reviewList" class="reviews"><div class="muted small">…</div></div>
    <p class="muted small how">${t('scoreHow')}</p>`;
  sheet.classList.add('open');
  sheet.scrollTop = keepScroll ? scroll : 0;
  $('#sheetClose').onclick = closeSheet;
  $('#handle').onclick = () => sheet.classList.toggle('full');
  $('#btnReport').onclick = () => requireLogin(() => openReport(id));
  $('#btnShare').onclick = () => share(p, n.score);
  renderReviewForm(id);
  loadReviews(id);
}

async function share(p, score) {
  const url = `${location.origin}${location.pathname}#place=${p.id}`;
  const text = t('shareText', { name: p.name, score: score ?? '–' });
  try {
    if (navigator.share) await navigator.share({ title: 'Surau Hidup', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('📋 ✓'); }
  } catch { /* user cancelled */ }
}

// ------------------------------------------------------------------ reviews
function starInput(name, value = 0) {
  return `<div class="stars-in" data-name="${name}" data-value="${value}">${[1, 2, 3, 4, 5]
    .map((i) => `<button type="button" data-v="${i}" class="${i <= value ? 'on' : ''}" aria-label="${i}">★</button>`).join('')}</div>`;
}

function bindStars(root) {
  for (const w of $$('.stars-in', root)) {
    for (const b of $$('button', w)) {
      b.onclick = () => {
        const v = +b.dataset.v === +w.dataset.value ? 0 : +b.dataset.v;
        w.dataset.value = v;
        $$('button', w).forEach((x) => x.classList.toggle('on', +x.dataset.v <= v));
      };
    }
  }
}
const starVal = (root, name) => +$(`.stars-in[data-name="${name}"]`, root).dataset.value || null;

function renderReviewForm(id) {
  const box = $('#reviewForm');
  if (!store.user) {
    box.innerHTML = `<button class="btn ghost" id="revLogin">✍️ ${t('writeReview')}</button>`;
    $('#revLogin').onclick = () => requireLogin(() => renderReviewForm(id));
    return;
  }
  box.innerHTML = `<form class="review-form" id="revForm">${starInput('rating')}
    <textarea maxlength="1000" rows="2" placeholder="${t('reviewPlaceholder')}"></textarea>
    <button class="btn primary sm" type="submit">${t('post')}</button></form>`;
  bindStars(box);
  $('#revForm').onsubmit = async (e) => {
    e.preventDefault();
    const rating = starVal(box, 'rating');
    if (!rating) { toast('★ 1-5'); return; }
    try {
      await store.addReview(id, rating, $('textarea', box).value);
      toast(t('thanks'));
      loadReviews(id);
    } catch (err) { toast(t(err.message)); }
  };
}

async function loadReviews(id) {
  const list = $('#reviewList');
  try {
    const rows = await store.reviews(id);
    if (selectedId !== id) return;
    list.innerHTML = rows.length ? rows.map((r) => `
      <div class="review"><div class="avatar">${esc(r.author_name?.[0] || '?')}</div>
        <div><div><b>${esc(r.author_name)}</b> <span class="gold">${'★'.repeat(r.rating)}</span><span class="dim">${'★'.repeat(5 - r.rating)}</span>
        <span class="muted small">· ${timeAgo(r.updated_at)}</span></div>
        ${r.body ? `<div>${esc(r.body)}</div>` : ''}</div></div>`).join('')
      : `<div class="muted small">${t('noReviews')}</div>`;
  } catch { list.innerHTML = `<div class="muted small">${t('GENERIC')}</div>`; }
}

// ------------------------------------------------------------------ report flow
function requireLogin(next) {
  if (store.user) return next();
  if (!(store.mode === 'live' && CONFIG.AUTH === 'anonymous')) toast(t('LOGIN_REQUIRED'));
  store.signIn().then(() => { if (store.user) next(); }).catch((e) => toast(t(e.message)));
}

// In anonymous mode there is nothing to sign in to - no account button / sign-out.
const silentAuth = () => store.mode === 'live' && CONFIG.AUTH === 'anonymous';

function getPos() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('GPS_DENIED'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('GPS_DENIED')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });
}

function startPrayedFlow() {
  requireLogin(async () => {
    toast(t('locating'));
    let pos = null;
    try { pos = await getPos(); } catch (e) { if (store.mode === 'live') { toast(t(e.message)); return; } }
    const origin = pos || { lat: map.getCenter().lat, lng: map.getCenter().lng };
    const near = store.places
      .map((p) => ({ p, d: distanceM(origin.lat, origin.lng, p.lat, p.lng) }))
      .sort((a, b) => a.d - b.d);
    const inRange = near.filter((x) => x.d <= CONFIG.REPORT_RADIUS_M);
    // Demo without a nearby fix: offer places around the map centre so the flow can be tried anywhere.
    const choices = inRange.length ? inRange.slice(0, 6) : store.mode === 'demo' ? near.slice(0, 6) : [];
    if (choices.length === 1 && inRange.length) return openReport(choices[0].p.id, pos);
    if (!choices.length) {
      openModal(`<h2>${t('iPrayed')}</h2><p>${t('noNearby', { m: CONFIG.REPORT_RADIUS_M })}</p>
        <div class="row-btns"><button class="btn" data-close>${t('cancel')}</button>
        <button class="btn primary" id="goAdd">＋ ${t('addPlace')}</button></div>`);
      $('#goAdd').onclick = () => openAddPlace(pos);
      return;
    }
    openModal(`<h2>${t('choosePlace')}</h2>${store.mode === 'demo' && !inRange.length ? `<p class="muted small">${t('demoNoGps')}</p>` : ''}
      <div class="choose">${choices.map((x) => `<button class="result" data-id="${x.p.id}">
        <span class="dot lvl-${nadi(store.stats.get(x.p.id), x.p).level}"></span><span class="rname">${esc(x.p.name)}</span>
        <span class="rkind">${Math.round(x.d) < 1000 ? `${Math.round(x.d)} m` : `${fmt(x.d / 1000, 1)} km`}</span></button>`).join('')}</div>
      <div class="row-btns"><button class="btn" data-close>${t('cancel')}</button></div>`);
    for (const b of $$('.choose .result')) b.onclick = () => openReport(+b.dataset.id, inRange.length ? pos : null);
  });
}

function openReport(placeId, pos = undefined) {
  const p = store.placeById(placeId);
  const prayers = [...DAILY_PRAYERS, 'jumaat', ...(RAMADHAN ? ['terawih'] : [])];
  const guess = guessPrayer(new Date(), RAMADHAN);
  const quick = p.kind === 'masjid' ? [20, 50, 100, 200, 400, 800] : [5, 10, 20, 30, 50, 80];
  const tags = [...BASE_TAGS, ...(RAMADHAN ? RAMADHAN_TAGS : [])];
  openModal(`
    <form id="reportForm" class="form">
      <h2>${t('reportTitle')}</h2><p class="muted">${esc(p.name)}</p>
      ${store.mode === 'demo' ? `<p class="note">${t('demoNoGps')}</p>` : ''}
      <label>${t('whichPrayer')}</label>
      <div class="seg" id="prayerSeg">${prayers.map((k) => `<button type="button" data-v="${k}" class="${k === guess ? 'on' : ''}">${t(k)}</button>`).join('')}</div>
      <label>${t('howMany')}</label>
      <div class="seg quick">${quick.map((q) => `<button type="button" data-v="${q}">${q}</button>`).join('')}</div>
      <input type="number" id="jemaah" min="1" max="20000" inputmode="numeric" required placeholder="0">
      <label>${t('femalePct')} <output id="femOut">–</output></label>
      <input type="range" id="female" min="0" max="100" step="5" value="20">
      <label>${t('kidsCount')}</label>
      <div class="stepper"><button type="button" data-d="-1">−</button><input type="number" id="kids" min="0" max="5000" value="0" inputmode="numeric"><button type="button" data-d="1">＋</button></div>
      <div class="two-col">
        <div><label>${t('rateVibe')}</label>${starInput('vibe')}</div>
        <div><label>${t('rateHygiene')}</label>${starInput('hygiene')}</div>
      </div>
      <label>${t('tagsTitle')} <span class="muted small">(${t('optional')})</span></label>
      <div class="tagpick">${tags.map((k) => `<button type="button" data-v="${k}">${t(k)}</button>`).join('')}</div>
      <label>${t('donationQ')} <span class="muted small">(${t('optional')})</span></label>
      <input type="number" id="donation" min="0" max="1000000" step="1" inputmode="decimal" placeholder="RM">
      <div class="row-btns"><button type="button" class="btn" data-close>${t('cancel')}</button>
        <button type="submit" class="btn primary">${t('submit')}</button></div>
    </form>`);
  const f = $('#reportForm');
  bindStars(f);
  let femaleTouched = false;
  for (const b of $$('#prayerSeg button', f)) {
    b.onclick = () => $$('#prayerSeg button', f).forEach((x) => x.classList.toggle('on', x === b));
  }
  for (const b of $$('.quick button', f)) b.onclick = () => { $('#jemaah', f).value = b.dataset.v; };
  $('#female', f).oninput = (e) => { femaleTouched = true; $('#femOut', f).textContent = `${e.target.value}%`; };
  for (const b of $$('.stepper button', f)) {
    b.onclick = () => { const k = $('#kids', f); k.value = Math.max(0, (+k.value || 0) + +b.dataset.d); };
  }
  for (const b of $$('.tagpick button', f)) b.onclick = () => b.classList.toggle('on');

  f.onsubmit = async (e) => {
    e.preventDefault();
    const jemaah = Math.round(+$('#jemaah', f).value);
    if (!(jemaah >= 1)) { $('#jemaah', f).focus(); return; }
    const btn = $('button[type=submit]', f);
    btn.disabled = true;
    try {
      let at = pos;
      if (at === undefined && store.mode === 'live') {
        toast(t('locating'));
        at = await getPos();
      }
      const don = $('#donation', f).value;
      await store.submitReport({
        place_id: placeId,
        prayer: $('#prayerSeg .on', f)?.dataset.v || guess,
        jemaah,
        female_pct: femaleTouched ? +$('#female', f).value : null,
        kids: +$('#kids', f).value || 0,
        vibe: starVal(f, 'vibe'),
        hygiene: starVal(f, 'hygiene'),
        tags: $$('.tagpick .on', f).map((x) => x.dataset.v),
        donation: don === '' ? null : +don,
        lat: at?.lat ?? null,
        lng: at?.lng ?? null,
      });
      closeModal();
      toast(t('thanks'));
      openPlace(placeId);
      flash(placeId);
    } catch (err) {
      toast(t(err.message));
      btn.disabled = false;
    }
  };
}

// ------------------------------------------------------------------ add place
function openAddPlace(pos) {
  requireLogin(() => {
    openModal(`<form class="form" id="addForm"><h2>${t('addPlace')}</h2>
      <label>${t('placeName')}</label><input id="pName" required minlength="3" maxlength="120" placeholder="Surau …">
      <label>${t('placeKind')}</label>
      <div class="seg" id="kindSeg"><button type="button" data-v="surau" class="on">${t('surau')}</button><button type="button" data-v="masjid">${t('masjid')}</button></div>
      <label>${t('placeCapacity')}</label><input id="pCap" type="number" min="1" max="100000" inputmode="numeric">
      <div class="row-btns"><button type="button" class="btn" data-close>${t('cancel')}</button>
      <button class="btn primary" type="submit">📍 ${t('addHere')}</button></div></form>`);
    const f = $('#addForm');
    for (const b of $$('#kindSeg button', f)) b.onclick = () => $$('#kindSeg button', f).forEach((x) => x.classList.toggle('on', x === b));
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        let at = pos;
        if (!at) {
          try { at = await getPos(); } catch (err) {
            if (store.mode === 'live') throw err;
            at = { lat: map.getCenter().lat, lng: map.getCenter().lng };
          }
        }
        const cap = +$('#pCap', f).value || null;
        const id = await store.addPlace({ name: $('#pName', f).value.trim(), kind: $('#kindSeg .on', f).dataset.v,
          lat: at.lat, lng: at.lng, capacity: cap });
        closeModal();
        toast(t('added'));
        openPlace(id, true);
      } catch (err) { toast(t(err.message)); }
    };
  });
}

// ------------------------------------------------------------------ leaderboard / feed / menu
function openLeaderboard() {
  const list = (kind) => {
    const rows = leaderboard(store.places, store.stats, kind).slice(0, 10);
    return rows.length ? rows.map((x, i) => `<button class="lb-row" data-id="${x.place.id}">
      <span class="rank r${i + 1}">${i + 1}</span><span class="rname">${esc(x.place.name)}</span>
      <span class="lb-score lvl-${x.level}">${x.score}</span></button>`).join('') : `<p class="muted">${t('leaderEmpty')}</p>`;
  };
  openModal(`<h2>🏆 ${t('leaderTitle')}</h2><p class="muted small">${t('leaderHint')}</p>
    <div class="seg" id="lbSeg"><button data-v="surau" class="on">${t('surau')}</button><button data-v="masjid">${t('masjid')}</button></div>
    <div id="lbList" class="lb">${list('surau')}</div>`);
  const bindRows = () => $$('.lb-row').forEach((b) => { b.onclick = () => { closeModal(); openPlace(+b.dataset.id, true); }; });
  for (const b of $$('#lbSeg button')) {
    b.onclick = () => {
      $$('#lbSeg button').forEach((x) => x.classList.toggle('on', x === b));
      $('#lbList').innerHTML = list(b.dataset.v);
      bindRows();
    };
  }
  bindRows();
}

function feedText(r) {
  const p = store.placeById(r.place_id);
  return t('feedItem', { n: r.jemaah, prayer: t(r.prayer), name: p ? p.name : '?' });
}

function renderTicker() {
  const r = store.recent[0];
  const el = $('#ticker');
  if (!r) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<i class="live-dot"></i><span>${esc(feedText(r))}</span><small>${timeAgo(r.created_at)}</small>`;
}

function openFeed() {
  openModal(`<h2><i class="live-dot"></i> ${t('feedTitle')}</h2><div class="feed">${store.recent.slice(0, 25).map((r) => `
    <button class="lb-row" data-id="${r.place_id}"><span class="rname">${esc(feedText(r))}</span><span class="muted small">${timeAgo(r.created_at)}</span></button>`).join('')}</div>`);
  $$('.feed .lb-row').forEach((b) => { b.onclick = () => { closeModal(); openPlace(+b.dataset.id, true); }; });
}

function openMenu() {
  openModal(`<div class="menu">
    <div class="brand-lg">☪ Surau Hidup</div><p class="muted">${t('tagline')}</p>
    <button class="lb-row" id="mBoard">🏆 ${t('leaderTitle')}</button>
    <button class="lb-row" id="mFeed">📡 ${t('feedTitle')}</button>
    <button class="lb-row" id="mAdd">＋ ${t('addPlace')}</button>
    ${silentAuth() ? '' : store.user ? `<button class="lb-row" id="mOut">↩ ${t('signOut')} (${esc(store.user.name)})</button>` : `<button class="lb-row" id="mIn">👤 ${t('signIn')}</button>`}
    <h3>${t('about')}</h3><p class="small">${t('aboutText')}</p><p class="small muted">${t('scoreHow')}</p></div>`);
  $('#mBoard').onclick = openLeaderboard;
  $('#mFeed').onclick = openFeed;
  $('#mAdd').onclick = () => openAddPlace(null);
  if ($('#mOut')) $('#mOut').onclick = () => { store.signOut(); closeModal(); };
  if ($('#mIn')) $('#mIn').onclick = () => { closeModal(); store.signIn(); };
}

function renderAccount() {
  const b = $('#accountBtn');
  b.hidden = !!store && silentAuth();
  if (store?.user) {
    b.textContent = (store.user.name || '?')[0].toUpperCase();
    b.className = 'avatar-btn';
    b.title = store.user.name;
    b.onclick = openMenu;
  } else {
    b.textContent = t('signIn');
    b.className = 'signin-btn';
    b.title = '';
    b.onclick = () => store.signIn();
  }
}

function renderBanner() {
  const msgs = [];
  if (store.mode === 'demo') msgs.push(`🧪 ${t('demoMode')}`);
  const days = daysUntilRamadhan();
  if (RAMADHAN) msgs.push(t('ramadhanNow'));
  else if (days > 0 && days <= 90) msgs.push(t('ramadhanIn', { n: days }));
  const el = $('#banner');
  el.innerHTML = msgs.map((m) => `<div>${esc(m)}</div>`).join('');
  el.hidden = !msgs.length || sessionStorage.getItem('surau_hidup_banner') === 'x';
  el.onclick = () => { el.hidden = true; sessionStorage.setItem('surau_hidup_banner', 'x'); };
  document.body.classList.toggle('ramadhan', RAMADHAN);
}

function locateMe() {
  getPos().then((pos) => {
    if (userDot) userDot.remove();
    userDot = L.circleMarker([pos.lat, pos.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map);
    map.flyTo([pos.lat, pos.lng], 16);
  }).catch((e) => toast(t(e.message)));
}

// ------------------------------------------------------------------ modal / toast
function openModal(html) {
  const m = $('#modal');
  $('.modal-card', m).innerHTML = html;
  m.hidden = false;
  for (const b of $$('[data-close]', m)) b.onclick = closeModal;
}

function closeModal() { $('#modal').hidden = true; }

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

init();
