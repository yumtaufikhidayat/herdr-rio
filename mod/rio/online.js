// Dua sumber publik: Open-Meteo (cari tempat → koordinat) dan myquran (jadwal resmi Kemenag per kabupaten/kota).
// Yang dikirim cuma nama tempat dan tanggal.
import { exec } from "herdr";

const get = async (args) => {
  const r = await exec("curl", ["-fsS", "--max-time", "15", ...args], { timeout: 20000 });
  if (r.code !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
};

const TZ = { "Asia/Jakarta": 7, "Asia/Pontianak": 7, "Asia/Makassar": 8, "Asia/Jayapura": 9 };

// → [[nama, lat, lon, zona, kabupaten/kota], ...] sama bentuknya dengan daftar kota bawaan.
export async function searchPlaces(query) {
  const j = await get(["--get", "--data-urlencode", `name=${query}`, "https://geocoding-api.open-meteo.com/v1/search?count=8&language=id&countryCode=ID"]);
  return (j.results ?? []).filter((r) => TZ[r.timezone]).map((r) => [r.name.replace(/^(Kota|Kabupaten) /, ""), r.latitude, r.longitude, TZ[r.timezone], r.admin2 ?? `Kota ${r.name}`]);
}

// Jadwal Kemenag { Imsak: menit, ... } untuk satu tanggal, atau null kalau daerahnya nggak ketemu.
export async function official([name, , , , area], y, m, d) {
  const regency = /^Kabupaten /i.test(area ?? ""), term = (area ?? name).replace(/^(Kabupaten|Kotamadya|Kota Administrasi|Kota) /i, "");
  const found = (await get([`https://api.myquran.com/v2/sholat/kota/cari/${encodeURIComponent(term.toLowerCase())}`])).data ?? [];
  const same = (prefix) => found.find((x) => x.lokasi === `${prefix} ${term.toUpperCase()}`);
  const hit = regency ? same("KAB.") : same("KOTA") ?? same("KAB.");
  if (!hit) return null;
  const j = (await get([`https://api.myquran.com/v2/sholat/jadwal/${hit.id}/${y}/${m}/${d}`])).data?.jadwal;
  if (!j) return null;
  const times = {};
  for (const n of ["Imsak", "Subuh", "Terbit", "Dzuhur", "Ashar", "Maghrib", "Isya"]) {
    const t = /^(\d\d):(\d\d)$/.exec(j[n.toLowerCase()] ?? "");
    if (!t) return null;
    times[n] = Number(t[1]) * 60 + Number(t[2]);
  }
  return { area: hit.lokasi, times, at: Date.now() };
}
