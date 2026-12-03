// Bahasa Melayu / English strings. t('key', {var}) - falls back to BM.
const STRINGS = {
  ms: {
    tagline: 'Surau saya hidup. Jom berjemaah!',
    search: 'Cari surau atau masjid…',
    all: 'Semua', surau: 'Surau', masjid: 'Masjid', live: 'Live sekarang', top: 'Paling hidup',
    signIn: 'Log masuk', signOut: 'Log keluar', demoMode: 'Mod demo - data contoh, disimpan dalam pelayar ini sahaja',
    iPrayedHere: 'Saya baru solat di sini', iPrayed: 'Saya baru solat',
    nadi: 'Nadi', thriving: 'Sangat hidup', alive: 'Hidup', quiet: 'Sunyi', sleeping: 'Belum ada laporan',
    attendance: 'Jemaah', donation: 'Derma', experience: 'Suasana & kebersihan',
    prayers: 'Jemaah 14 hari lepas (median)',
    subuh: 'Subuh', zohor: 'Zohor', asar: 'Asar', maghrib: 'Maghrib', isyak: 'Isyak', jumaat: 'Jumaat', terawih: 'Terawih',
    female: 'wanita', kids: 'kanak-kanak', reports: 'laporan', noData: '–',
    donationWeek: 'Derma minggu ini (anggaran)', donationNone: 'Belum ada anggaran derma minggu ini',
    vibe: 'Suasana', hygiene: 'Kebersihan',
    directions: 'Arah', share: 'Kongsi', capacity: 'Kapasiti', capacityUnknown: 'anggaran',
    shareText: '{name} hidup! Nadi {score}/100. Jom solat berjemaah 🤲',
    reviews: 'Ulasan', writeReview: 'Tulis ulasan', reviewPlaceholder: 'Kongsi pengalaman anda…',
    post: 'Hantar', noReviews: 'Belum ada ulasan. Jadilah yang pertama!',
    // report form
    reportTitle: 'Lapor jemaah', whichPrayer: 'Solat apa?', howMany: 'Anggaran bilangan jemaah',
    femalePct: 'Peratus jemaah wanita', kidsCount: 'Kanak-kanak', rateVibe: 'Suasana', rateHygiene: 'Kebersihan',
    tagsTitle: 'Ada apa di sini?', donationQ: 'Kutipan tabung minggu ini (jika tahu, RM)', optional: 'pilihan',
    submit: 'Hantar laporan', cancel: 'Batal', thanks: 'Terima kasih! Surau ini makin hidup 💚',
    locating: 'Mendapatkan lokasi…', noNearby: 'Tiada surau/masjid dalam {m} m. Tambah tempat baru?',
    choosePlace: 'Pilih tempat anda', demoNoGps: 'Demo: lokasi tidak disemak',
    // tags
    clean_toilet: '🧼 Tandas bersih', cool: '❄️ Sejuk', friendly: '🤝 Mesra', kids_friendly: '👶 Mesra kanak-kanak',
    parking: '🚗 Parking mudah', oku: '♿ Mesra OKU', kuliah: '📖 Ada kuliah', moreh: '🍵 Moreh',
    iftar: '🍽️ Iftar', tadarus: '📿 Tadarus', bubur_lambuk: '🍲 Bubur lambuk',
    // add place
    addPlace: 'Tambah surau/masjid', placeName: 'Nama', placeKind: 'Jenis', placeCapacity: 'Kapasiti (anggaran, pilihan)',
    addHere: 'Tambah di lokasi saya', added: 'Tempat ditambah. Terima kasih!',
    // leaderboard & feed
    leaderTitle: 'Paling hidup (14 hari)', leaderHint: 'Surau & masjid disusun berasingan - kecil pun boleh juara.',
    leaderEmpty: 'Belum cukup laporan.', feedTitle: 'Terkini', justNow: 'baru tadi', minAgo: '{n} min lalu',
    hourAgo: '{n} jam lalu', dayAgo: '{n} hari lalu', feedItem: '{n} jemaah {prayer} di {name}',
    ramadhanIn: '🌙 Ramadhan dalam {n} hari - pastikan surau anda di peta!', ramadhanNow: '🌙 Ramadhan Mubarak! Lapor terawih & moreh malam ini',
    about: 'Tentang', aboutText: 'Surau Hidup mengukur sokongan komuniti kepada surau & masjid melalui laporan jemaah selepas solat: bilangan jemaah (berbanding kapasiti), derma mingguan, serta suasana & kebersihan. Surau kecil yang penuh boleh mengatasi masjid besar yang lengang. Kami hanya mengira lawatan tanpa nama (tiada data peribadi). Data peta © OpenStreetMap.',
    scoreHow: 'Nadi 0-100 = 50% jemaah (berbanding kapasiti; Subuh & Isyak lebih berat; konsisten 5 waktu dikira) + 20% derma + 30% suasana & kebersihan.',
    // errors
    LOGIN_REQUIRED: 'Sila log masuk dahulu.', TOO_FAR: 'Anda perlu berada berhampiran tempat ini untuk melapor.',
    ALREADY_REPORTED: 'Anda sudah melapor solat ini hari ini.', DAILY_LIMIT: 'Had harian dicapai. Cuba esok.',
    PLACE_NOT_FOUND: 'Tempat tidak dijumpai.', DUPLICATE_NEARBY: 'Sudah ada tempat di lokasi ini.',
    BAD_AMOUNT: 'Jumlah derma tidak sah.', GENERIC: 'Ralat. Sila cuba lagi.',
    GPS_DENIED: 'Lokasi diperlukan. Benarkan akses lokasi dalam pelayar.',
  },
  en: {
    tagline: 'My surau is alive. Come pray with us!',
    search: 'Search surau or masjid…',
    all: 'All', surau: 'Surau', masjid: 'Masjid', live: 'Live now', top: 'Most alive',
    signIn: 'Sign in', signOut: 'Sign out', demoMode: 'Demo mode - sample data, saved in this browser only',
    iPrayedHere: 'I just prayed here', iPrayed: 'I just prayed',
    nadi: 'Pulse', thriving: 'Thriving', alive: 'Alive', quiet: 'Quiet', sleeping: 'No reports yet',
    attendance: 'Jemaah', donation: 'Donation', experience: 'Vibe & hygiene',
    prayers: 'Jemaah last 14 days (median)',
    subuh: 'Subuh', zohor: 'Zohor', asar: 'Asar', maghrib: 'Maghrib', isyak: 'Isyak', jumaat: 'Jumaat', terawih: 'Terawih',
    female: 'women', kids: 'kids', reports: 'reports', noData: '–',
    donationWeek: 'Donations this week (estimate)', donationNone: 'No donation estimate this week yet',
    vibe: 'Vibe', hygiene: 'Hygiene',
    directions: 'Directions', share: 'Share', capacity: 'Capacity', capacityUnknown: 'estimated',
    shareText: '{name} is alive! Pulse {score}/100. Come pray with us 🤲',
    reviews: 'Reviews', writeReview: 'Write a review', reviewPlaceholder: 'Share your experience…',
    post: 'Post', noReviews: 'No reviews yet. Be the first!',
    reportTitle: 'Report jemaah', whichPrayer: 'Which prayer?', howMany: 'Rough number of jemaah',
    femalePct: 'Share of women', kidsCount: 'Kids', rateVibe: 'Vibe', rateHygiene: 'Hygiene',
    tagsTitle: 'What is here?', donationQ: 'Tabung collection this week (if known, RM)', optional: 'optional',
    submit: 'Submit report', cancel: 'Cancel', thanks: 'Thank you! This surau is getting more alive 💚',
    locating: 'Getting your location…', noNearby: 'No surau/masjid within {m} m. Add a new place?',
    choosePlace: 'Choose your place', demoNoGps: 'Demo: location not checked',
    clean_toilet: '🧼 Clean toilet', cool: '❄️ Cool', friendly: '🤝 Friendly', kids_friendly: '👶 Kid-friendly',
    parking: '🚗 Easy parking', oku: '♿ Accessible', kuliah: '📖 Has kuliah', moreh: '🍵 Moreh',
    iftar: '🍽️ Iftar', tadarus: '📿 Tadarus', bubur_lambuk: '🍲 Bubur lambuk',
    addPlace: 'Add surau/masjid', placeName: 'Name', placeKind: 'Type', placeCapacity: 'Capacity (rough, optional)',
    addHere: 'Add at my location', added: 'Place added. Thank you!',
    leaderTitle: 'Most alive (14 days)', leaderHint: 'Surau and masjid are ranked separately - small can win too.',
    leaderEmpty: 'Not enough reports yet.', feedTitle: 'Latest', justNow: 'just now', minAgo: '{n} min ago',
    hourAgo: '{n} h ago', dayAgo: '{n} d ago', feedItem: '{n} jemaah at {prayer}, {name}',
    ramadhanIn: '🌙 Ramadhan in {n} days - make sure your surau is on the map!', ramadhanNow: '🌙 Ramadhan Mubarak! Report terawih & moreh tonight',
    about: 'About', aboutText: 'Surau Hidup measures community support for surau & masjid from jemaah reports after prayer: attendance (relative to capacity), weekly donations, and vibe & hygiene. A packed small surau can outshine a half-empty big masjid. We only count anonymous visits (no personal data). Map data © OpenStreetMap.',
    scoreHow: 'Pulse 0-100 = 50% attendance (vs capacity; Subuh & Isyak weigh more; consistency across all 5 prayers counts) + 20% donation + 30% vibe & hygiene.',
    LOGIN_REQUIRED: 'Please sign in first.', TOO_FAR: 'You need to be near this place to report.',
    ALREADY_REPORTED: 'You already reported this prayer today.', DAILY_LIMIT: 'Daily limit reached. Try tomorrow.',
    PLACE_NOT_FOUND: 'Place not found.', DUPLICATE_NEARBY: 'A place already exists here.',
    BAD_AMOUNT: 'Invalid donation amount.', GENERIC: 'Something went wrong. Please try again.',
    GPS_DENIED: 'Location is needed. Allow location access in your browser.',
  },
};

let lang = localStorage.getItem('surau_hidup_lang') || 'ms';

export const getLang = () => lang;
export function setLang(l) {
  lang = l;
  localStorage.setItem('surau_hidup_lang', l);
  document.documentElement.lang = l;
}

export function t(key, vars = {}) {
  const s = STRINGS[lang]?.[key] ?? STRINGS.ms[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
