// Hari libur, cuti bersama, dan hari besar.
// 2026 dan 2027 disalin dari SKB 3 Menteri (setneg.go.id). Tahun lain memakai kalender libur Indonesia dari Google (ikut diperbarui otomatis).
const ISLAM = "Tahun Baru Islam", NATAL = "Natal", FITRI = "Idulfitri", ADHA = "Iduladha";
const SKB = {
  2026: {
    libur: { "01-01": "Tahun Baru 2026", "01-16": "Isra Mikraj", "02-17": "Tahun Baru Imlek", "03-19": "Hari Suci Nyepi", "03-21": FITRI, "03-22": FITRI,
      "04-03": "Wafat Yesus Kristus", "04-05": "Paskah", "05-01": "Hari Buruh", "05-14": "Kenaikan Yesus Kristus", "05-27": ADHA, "05-31": "Waisak",
      "06-01": "Hari Lahir Pancasila", "06-16": ISLAM, "08-17": "Proklamasi Kemerdekaan", "08-25": "Maulid Nabi", "12-25": NATAL },
    cuti: { "02-16": "Imlek", "03-18": "Nyepi", "03-20": FITRI, "03-23": FITRI, "03-24": FITRI, "05-15": "Kenaikan Yesus Kristus", "05-28": ADHA, "12-24": NATAL },
  },
  2027: {
    libur: { "01-01": "Tahun Baru 2027", "01-05": "Isra Mikraj", "02-06": "Tahun Baru Imlek", "03-08": "Hari Suci Nyepi", "03-10": FITRI, "03-11": FITRI,
      "03-26": "Wafat Yesus Kristus", "03-28": "Paskah", "05-01": "Hari Buruh", "05-06": "Kenaikan Yesus Kristus", "05-17": ADHA, "05-20": "Waisak",
      "06-01": "Hari Lahir Pancasila", "06-06": ISLAM, "08-15": "Maulid Nabi", "08-17": "Proklamasi Kemerdekaan", "12-25": NATAL, "12-26": "Isra Mikraj" },
    cuti: { "02-05": "Imlek", "03-09": FITRI, "03-12": FITRI, "03-15": FITRI, "03-25": "Wafat Yesus Kristus", "05-18": ADHA, "05-19": "Waisak", "12-24": NATAL },
  },
};
// Hari besar yang bukan tanggal merah.
const NATIONAL = { "04-21": "Hari Kartini", "05-02": "Hari Pendidikan Nasional", "05-20": "Hari Kebangkitan Nasional", "10-01": "Hari Kesaktian Pancasila",
  "10-28": "Hari Sumpah Pemuda", "11-10": "Hari Pahlawan", "12-22": "Hari Ibu", "12-31": "Malam Tahun Baru" };
const HIJRI = { "8-1": "Awal Ramadan", "8-17": "Nuzulul Qur'an", "11-9": "Hari Arafah", "0-10": "Hari Asyura" }; // bulan (0 = Muharram)-tanggal

// Teks ICS → { "yyyy-mm-dd": [[jenis, nama]] } untuk tanggal merah dan cuti bersama.
export function parse(ics) {
  const out = {};
  for (const block of ics.replace(/\r\n /g, "").split("BEGIN:VEVENT").slice(1)) {
    const date = /DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/.exec(block), title = (/SUMMARY:(.*)/.exec(block)?.[1] ?? "").trim();
    if (!date || !/DESCRIPTION:Hari libur nasional/.test(block)) continue;
    const cuti = /^(Cuti Bersama|Joint Holiday( for)?)\s*/i;
    (out[`${date[1]}-${date[2]}-${date[3]}`] ??= []).push([cuti.test(title) ? "cuti" : "libur", title.replace(cuti, "")]);
  }
  return out;
}

// Tabel di atas dan kalender Google pakai nama Indonesia; diterjemahkan saat ditampilkan.
const EN = { "Tahun Baru 2026": "New Year 2026", "Tahun Baru 2027": "New Year 2027", "Isra Mikraj": "Isra and Mi'raj", "Tahun Baru Imlek": "Chinese New Year", Imlek: "Chinese New Year",
  "Hari Suci Nyepi": "Nyepi (Day of Silence)", Idulfitri: "Eid al-Fitr", Iduladha: "Eid al-Adha", "Wafat Yesus Kristus": "Good Friday", Paskah: "Easter Sunday",
  "Hari Buruh": "Labour Day", "Kenaikan Yesus Kristus": "Ascension Day", Waisak: "Vesak Day", "Hari Lahir Pancasila": "Pancasila Day", "Tahun Baru Islam": "Islamic New Year",
  "Proklamasi Kemerdekaan": "Independence Day", "Maulid Nabi": "Prophet's Birthday", Natal: "Christmas Day", "Hari Kartini": "Kartini Day",
  "Hari Pendidikan Nasional": "National Education Day", "Hari Kebangkitan Nasional": "National Awakening Day", "Hari Kesaktian Pancasila": "Pancasila Sanctity Day",
  "Hari Sumpah Pemuda": "Youth Pledge Day", "Hari Pahlawan": "Heroes' Day", "Hari Ibu": "Mother's Day", "Malam Tahun Baru": "New Year's Eve",
  "Awal Ramadan": "Start of Ramadan", "Nuzulul Qur'an": "Quran Revelation Night", "Hari Arafah": "Day of Arafah", "Hari Asyura": "Day of Ashura" };

// Semua keterangan untuk satu tanggal: [[jenis, nama]], jenis "libur" | "cuti" | "besar". h = tanggal Hijriah hari itu.
export function on(y, m, d, google, h) {
  const md = `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const official = SKB[y];
  const list = official
    ? [...(official.libur[md] ? [["libur", official.libur[md]]] : []), ...(official.cuti[md] ? [["cuti", official.cuti[md]]] : [])]
    : [...(google?.[`${y}-${md}`] ?? [])];
  for (const name of [NATIONAL[md], HIJRI[`${h.month}-${h.day}`]]) if (name) list.push(["besar", name]);
  return list.map(([kind, name]) => [kind, EN[name] ?? name]);
}
