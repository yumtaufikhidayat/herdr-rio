// Jadwal sholat dihitung lokal (tanpa internet). Patokan Kemenag: Subuh 20°, Isya 18°, Ashar bayangan 1x, ihtiyat 2 menit.
export const CITIES = [
  ["Banda Aceh", 5.55, 95.32, 7], ["Medan", 3.59, 98.67, 7], ["Padang", -0.95, 100.35, 7], ["Pekanbaru", 0.51, 101.45, 7],
  ["Batam", 1.13, 104.05, 7], ["Palembang", -2.99, 104.76, 7], ["Bandar Lampung", -5.43, 105.26, 7], ["Serang", -6.12, 106.15, 7],
  ["Jakarta", -6.18, 106.83, 7], ["Bogor", -6.60, 106.80, 7], ["Bandung", -6.92, 107.61, 7], ["Cirebon", -6.73, 108.55, 7],
  ["Semarang", -6.99, 110.42, 7], ["Yogyakarta", -7.80, 110.37, 7], ["Surakarta", -7.57, 110.83, 7], ["Surabaya", -7.25, 112.75, 7],
  ["Malang", -7.98, 112.63, 7], ["Pontianak", -0.03, 109.34, 7], ["Denpasar", -8.65, 115.22, 8], ["Mataram", -8.58, 116.12, 8],
  ["Kupang", -10.17, 123.61, 8], ["Banjarmasin", -3.32, 114.59, 8], ["Balikpapan", -1.27, 116.83, 8], ["Makassar", -5.15, 119.43, 8],
  ["Manado", 1.47, 124.84, 8], ["Ambon", -3.65, 128.19, 9], ["Jayapura", -2.53, 140.72, 9]];
// Nama kota bawaan, atau tempat hasil pencarian (sudah berbentuk [nama, lat, lon, zona, daerah]).
export const city = (name) => Array.isArray(name) ? name : CITIES.find((c) => c[0] === name) ?? CITIES.find((c) => c[0] === "Jakarta");
export const zone = (tz) => ({ 7: "WIB", 8: "WITA", 9: "WIT" })[tz];

const R = Math.PI / 180;
const sin = (d) => Math.sin(d * R), cos = (d) => Math.cos(d * R), mod = (x, n) => ((x % n) + n) % n;

// Waktu lokal kota (menit sejak 00.00) untuk tanggal y-m-d.
export const key = (y, m, d, c) => `${c[0]}|${c[1]}|${y}-${m}-${d}`;
let fetched = {}; // jadwal resmi yang sudah diambil, menimpa hitungan
export const use = (map) => { fetched = map ?? {}; };
export function times(y, m, day, c) {
  const real = fetched[key(y, m, day, c)]?.times;
  return computed(y, m, day, c).map(([n, t]) => [n, real?.[n] ?? t]);
}
export function computed(y, m, day, [, lat, lon, tz]) {
  const d = Date.UTC(y, m - 1, day, 12 - tz) / 86400000 + 2440587.5 - 2451545;
  const g = mod(357.529 + 0.98560028 * d, 360), q = mod(280.459 + 0.98564736 * d, 360);
  const L = q + 1.915 * sin(g) + 0.020 * sin(2 * g), e = 23.439 - 0.00000036 * d;
  const ra = mod(Math.atan2(cos(e) * sin(L), cos(L)) / R / 15, 24), decl = Math.asin(sin(e) * sin(L)) / R;
  const noon = 12 + tz - lon / 15 - (mod(q / 15 - ra + 12, 24) - 12);
  const arc = (alt) => Math.acos((sin(alt) - sin(lat) * sin(decl)) / (cos(lat) * cos(decl))) / R / 15;
  const asr = Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl) * R))) / R;
  const at = (hours, extra = 2) => Math.ceil(hours * 60) + extra;
  const fajr = at(noon - arc(-20));
  return [["Imsak", fajr - 10], ["Subuh", fajr], ["Terbit", Math.floor((noon - arc(-0.833)) * 60) - 3], ["Dzuhur", at(noon, 3)],
    ["Ashar", at(noon + arc(asr))], ["Maghrib", at(noon + arc(-0.833), 3)], ["Isya", at(noon + arc(-18))]];
}

// Nama Indonesia dipakai sebagai kunci data; ini yang ditampilkan.
const LABELS = { Imsak: "Imsak", Subuh: "Fajr", Terbit: "Sunrise", Dzuhur: "Dhuhr", Ashar: "Asr", Maghrib: "Maghrib", Isya: "Isha" };
export const label = (name) => LABELS[name] ?? name;

export const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}.${String(min % 60).padStart(2, "0")}`;

// Jadwal hari ini di kota itu, plus sholat berikutnya (Imsak dan Terbit bukan sholat).
export function today(name, now = Date.now()) {
  const c = city(name), local = new Date(now + c[3] * 3600000);
  const ymd = (t) => [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
  const list = times(...ymd(local), c), minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const prayers = (l) => l.filter(([n]) => n !== "Imsak" && n !== "Terbit");
  let next = prayers(list).find(([, t]) => t > minute), wait = next && next[1] - minute;
  if (!next) { next = prayers(times(...ymd(new Date(local.getTime() + 86400000)), c))[0]; wait = 1440 - minute + next[1]; }
  return { city: c[0], zone: zone(c[3]), list, next, wait };
}

// Sholat yang waktunya baru masuk (toleransi 2 menit, kalau timer sempat tertunda), atau null. key unik per hari dan kota.
export function due(name, now = Date.now()) {
  const p = today(name, now), local = new Date(now + city(name)[3] * 3600000);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const hit = p.list.find(([n, t]) => n !== "Imsak" && n !== "Terbit" && minute >= t && minute < t + 2);
  return hit ? { name: hit[0], at: hit[1], city: p.city, zone: p.zone, key: `${local.toISOString().slice(0, 10)} ${p.city} ${hit[0]}` } : null;
}
