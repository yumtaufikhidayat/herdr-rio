// Tanggal Hijriah dihitung lokal dengan kriteria MABIMS (hilal ≥3°, elongasi ≥6,4° saat matahari terbenam di Aceh),
// patokan yang dipakai Kemenag. Sidang isbat tetap bisa beda 1 hari.
export const MONTHS = ["Muharram", "Safar", "Rabi al-Awwal", "Rabi al-Thani", "Jumada al-Ula", "Jumada al-Thani", "Rajab", "Shaban", "Ramadan", "Shawwal", "Dhu al-Qadah", "Dhu al-Hijjah"];
const R = Math.PI / 180, DAY = 86400000;
const sin = (d) => Math.sin(d * R), cos = (d) => Math.cos(d * R), mod = (x, n) => ((x % n) + n) % n;
const LAT = 5.55, LON = 95.32;

// Ijtimak ke-k (Meeus bab 49), dalam hari Julian.
function newMoon(k) {
  const T = k / 1236.85, E = 1 - 0.002516 * T;
  const M = 2.5534 + 29.1053567 * k, Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T * T;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T, O = 124.7746 - 1.56375588 * k;
  return 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T
    - 0.4072 * sin(Mp) + 0.17241 * E * sin(M) + 0.01608 * sin(2 * Mp) + 0.01039 * sin(2 * F)
    + 0.00739 * E * sin(Mp - M) - 0.00514 * E * sin(Mp + M) + 0.00208 * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F)
    - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F)
    + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(O);
}

// Posisi bulan (suku-suku utama), derajat.
function moon(jd) {
  const d = jd - 2451545;
  const L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d;
  const D = 297.85 + 12.190749 * d, S = 357.529 + 0.98560028 * d;
  return {
    lon: L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(S) - 0.114 * sin(2 * F),
    lat: 5.128 * sin(F) + 0.281 * sin(M + F) + 0.278 * sin(M - F) + 0.173 * sin(2 * D - F),
  };
}

const sunLon = (jd) => { const d = jd - 2451545, g = 357.529 + 0.98560028 * d; return 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g); };

function equatorial(lon, lat, jd) {
  const e = 23.439 - 0.00000036 * (jd - 2451545);
  const ra = Math.atan2(sin(lon) * cos(e) - Math.tan(lat * R) * sin(e), cos(lon)) / R;
  return { ra, dec: Math.asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) / R };
}

const altitude = ({ ra, dec }, jd) => {
  const h = mod(280.46061837 + 360.98564736629 * (jd - 2451545) + LON - ra, 360);
  return Math.asin(sin(LAT) * sin(dec) + cos(LAT) * cos(dec) * cos(h)) / R;
};

// Hari (hari ke- sejak 1970) tanggal 1 untuk bulan yang diawali ijtimak ke-k.
const starts = new Map();
// Tanggal merah Hijriah di SKB 2026–2027 mengunci awal bulannya sesuai kalender Kemenag:
// [tanggal Masehi, bulan (0 = Muharram), tanggal Hijriah].
const SKB = [["2026-01-16", 6, 27], ["2026-03-21", 9, 1], ["2026-05-27", 11, 10], ["2026-06-16", 0, 1], ["2026-08-25", 2, 12],
  ["2027-01-05", 6, 27], ["2027-03-10", 9, 1], ["2027-05-17", 11, 10], ["2027-06-06", 0, 1], ["2027-08-15", 2, 12], ["2027-12-26", 6, 27]];
let fixed, official; // k → tanggal 1 versi pemerintah, menimpa hitungan
export const use = (map) => {
  fixed ??= Object.fromEntries(SKB.map(([iso, month, day]) => {
    const first = Date.parse(iso) / DAY - (day - 1);
    let k = Math.round((first + 2440587.5 - 2451550.1) / 29.530588861);
    k = [k, k - 1, k + 1].find((x) => mod(9 + x, 12) === month);
    return [k, first];
  }));
  official = { ...fixed, ...map }; // hasil sidang isbat (kalender Google) menang
};
function monthStart(k) {
  if (!official) use();
  if (official[k] != null) return official[k];
  return computed(k);
}
function computed(k) {
  if (starts.has(k)) return starts.get(k);
  const conj = newMoon(k), day = Math.floor((conj - 2440587.5) + 7 / 24); // tanggal ijtimak (WIB)
  let sunset = day + 2440587.5 + 11.75 / 24; // kira-kira 18.45 WIB, lalu disesuaikan
  for (let i = 0; i < 4; i++) sunset += (altitude(equatorial(sunLon(sunset), 0, sunset), sunset) + 0.833) / 360;
  const m = moon(sunset), eq = equatorial(m.lon, m.lat, sunset), alt = altitude(eq, sunset);
  const topo = alt - 0.95 * cos(alt);
  const elong = Math.acos(cos(m.lat) * cos(m.lon - sunLon(sunset))) / R;
  const seen = conj < sunset && topo >= 3 && elong >= 6.4;
  starts.set(k, day + (seen ? 1 : 2));
  return starts.get(k);
}

// y, m (1-12), d Masehi → { day, month, year, name }.
export function hijri(y, m, d) {
  const target = Date.UTC(y, m - 1, d) / DAY;
  let k = Math.floor((target + 2440587.5 - 2451550.1) / 29.530588861) + 1;
  while (monthStart(k) > target) k--;
  const n = 1420 * 12 + 9 + k; // ijtimak ke-0 (Jan 2000) mengawali Syawal 1420
  const month = mod(n, 12);
  return { day: target - monthStart(k) + 1, month, year: Math.floor(n / 12), name: MONTHS[month] };
}
export const label = (h) => `${h.day} ${h.name} ${h.year} AH`;

// Kalender hari libur Indonesia (publik, dari Google) memuat tanggal yang diputuskan sidang isbat.
export const SOURCE = "https://calendar.google.com/calendar/ical/id.indonesian%23holiday%40group.v.calendar.google.com/public/basic.ics";
// Hanya acara yang ditentukan isbat: [pola judul, bulan (0 = Muharram), tanggal].
const ANCHORS = [[/^1 Ramadan$/i, 8, 1], [/^Hari Idul Fitri$/i, 9, 1], [/^Idul Adha/i, 11, 10]];

// Teks ICS → { k: tanggal 1 }. Yang masih "(belum pasti)" dilewati; selisih > 2 hari dari hitungan dianggap salah data.
export function parseOfficial(ics) {
  const found = {};
  const events = ics.replace(/\r\n /g, "").split("BEGIN:VEVENT").slice(1).map((b) => ({
    date: /DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/.exec(b), title: (/SUMMARY:(.*)/.exec(b)?.[1] ?? "").trim() }))
    .filter((e) => e.date).sort((a, b) => a.date[0].slice(-8).localeCompare(b.date[0].slice(-8)));
  for (const { date, title } of events) {
    if (/belum pasti/i.test(title)) continue;
    const anchor = ANCHORS.find(([re]) => re.test(title));
    if (!anchor) continue;
    const [, month, day] = anchor;
    const first = Date.UTC(+date[1], +date[2] - 1, +date[3]) / DAY - (day - 1);
    // Acara yang masih jauh belum lewat sidang isbat, jadi belum bisa dipercaya.
    if (first > Date.now() / DAY + 30) continue;
    const n = Math.round((first + 2440587.5 - 2451550.1) / 29.530588861) + 1420 * 12 + 9;
    const k = [0, -1, 1].map((x) => n + x - (1420 * 12 + 9)).find((k) => mod(1420 * 12 + 9 + k, 12) === month);
    // Idul Fitri/Adha muncul dua hari; yang pertama (tanggal paling awal) yang dipakai.
    if (k != null && found[k] == null && Math.abs(computed(k) - first) <= 2) found[k] = first;
  }
  return found;
}
