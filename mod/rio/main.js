// Harness Rio: explorer, tab bar, board/detail worker, dan dialog. Data dari ~/rio/scripts/rio.py.
import { View, div, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView } from "gpui-base";
import { exec, home, props, shared, setShared, run, notify, checking, openOverlay, closeOverlay, spaces, panes, window as appWindow, layout } from "herdr";
import { C, MONO, text, mono, tag, box, button, section, open, sendRio } from "./ui.js";
import * as pomo from "./pomo.js";
import * as prayer from "./prayer.js";
import * as hijri from "./hijri.js";
import * as online from "./online.js";
import * as holidays from "./holidays.js";

const EMPTY = { plans: [], inbox: [], workers: [], github: { pr: [], issue: [] }, usage: { days: {}, projects: {} }, projects: [], max: 3 };
// "2026-12-30T16:16" → "Wed, Dec 30, 2026 · 16:16"; tanpa jam kalau datanya cuma tanggal.
const stamp = (iso) => {
  const [day, time] = String(iso).split("T"), date = new Date(`${day}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(iso);
  return `${DAYS_EN[date.getDay()].slice(0, 3)}, ${shortDay(day)}, ${date.getFullYear()}${time ? ` · ${time.slice(0, 5)}` : ""}`;
};
const dialog = (view, extra) => openOverlay({ mod: "rio", props: { view, ...extra }, kind: "dialog", ...(view === "stats" ? { width: 1040, height: 500 } : { width: 1180, height: 760 }) });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Batas atas menit per fase Pomodoro.
const POMO_MAX = { focus: 180, rest: 60 };
// Tujuh tanggal terakhir, format sama dengan today().
const lastDays = () => [...Array(7)].map((_, i) => { const x = new Date(Date.now() - (6 - i) * 86400000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; });
// "2026-12-30" → "Dec 30"
const shortDay = (iso) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}`;
// Joke diambil dari JokeAPI (mode aman), ganti tiap sapaan berganti. Nggak ada data yang dikirim.
const JOKE_URL = "https://v2.jokeapi.dev/joke/Programming,Pun,Misc?safe-mode";
const PERIODS = { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Up late" };
const period = (d = new Date()) => { const h = d.getHours(); return h < 4 || h >= 21 ? "night" : h < 11 ? "morning" : h < 17 ? "afternoon" : "evening"; };
// Lewat tengah malam masih terhitung "night" yang sama.
const jokeSlot = () => { const d = new Date(); if (d.getHours() < 4) d.setDate(d.getDate() - 1); return `${d.toDateString()} ${period()}`; };
const jokeText = () => shared("rio.joke")?.text ?? "Debugging: removing the needles from the haystack.";
const syncJoke = async () => {
  const last = shared("rio.joke"), slot = jokeSlot();
  if (last?.slot === slot || Date.now() - (last?.tried ?? 0) < 600000) return;
  setShared("rio.joke", { ...last, tried: Date.now() });
  try {
    const r = await exec("curl", ["-fsS", "--max-time", "15", JOKE_URL], { timeout: 20000 });
    const j = JSON.parse(r.stdout), line = j.type === "twopart" ? `${j.setup}\n${j.delivery}` : j.joke;
    if (line) setShared("rio.joke", { slot, text: line, tried: 0 });
  } catch { /* joke lama tetap dipakai, dicoba lagi 10 menit lagi */ }
};
// Bintang berkelap-kelip di depan joke: bentuk dan warnanya ganti bergiliran.
const TWINKLE = ["·", "✧", "✦", "✶", "✸", "✶", "✦", "✧"];
// Detik → "2h 38m".
const duration = (s) => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m` : `${Math.floor(s / 60)}m`;
const tokens = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : String(n ?? 0);
const openItems = (d) => d.inbox.filter((i) => i.stage !== "selesai");
const decisions = (d) => openItems(d).filter((i) => i.stage !== "dikerjakan").filter((i) => ["ide", "perlu dijawab"].includes(i.stage) || ["putusan", "review", "pr", "issue", "task"].includes(i.type));
// Grafik hardware: 60 sampel tiap ±1 detik = 1 menit terakhir. iostat sekalian jadi jeda 1 detiknya.
const HW = [["cpu", "CPU", "lime"], ["gpu", "GPU", "cyan"], ["ram", "RAM", "violet"], ["disk", "DISK", "orange"]];
const HW_N = 60, HW_W = 116, HW_H = 30;
const HW_SH = `
PATH="$PATH:/usr/sbin:/sbin:/usr/bin:/bin"
IF=$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')
net() { [ -n "$IF" ] && netstat -ibn -I "$IF" | awk '/<Link#/{print $(NF-4), $(NF-1); exit}'; }
before=$(net)
iostat -n 0 -c 2 -w 1 | awk 'END{if (NF >= 3) print "cpu="$1+$2}'
echo "$before $(net)" | awk 'NF==4{printf "rx=%.0f\\ntx=%.0f\\n", $3-$1, $4-$2}'
sysctl -n vm.swapusage | awk '{gsub("M",""); print "swap="$6; print "swaptotal="$3}'
pmset -g batt | awk '/AC Power/{ac=1} /InternalBattery/{if (match($0, /[0-9]+%/)) print "batt="substr($0, RSTART, RLENGTH-1); print "ac="ac+0}'
ioreg -r -d 1 -c IOAccelerator | sed -n 's/.*"Device Utilization %"=\\([0-9]*\\).*/gpu=\\1/p' | head -1
vm_stat | awk -v ps="$(sysctl -n hw.pagesize)" -v mem="$(sysctl -n hw.memsize)" '/Pages active/{a=$3} /Pages wired down/{w=$4} /occupied by compressor/{c=$5} END{if (mem > 0) print "ram="100*(a+w+c)*ps/mem}'
df -kP /System/Volumes/Data | awk 'NR==2{gsub("%","",$5); print "disk="$5}'
`;
let health = { at: 0 }; // kesehatan baterai jarang berubah, cukup dibaca tiap menit
const HEALTH_SH = `/usr/sbin/system_profiler SPPowerDataType | awk -F': *' '/Cycle Count/{print "cycle="$2} /Maximum Capacity/{print "max="$2+0} /Condition/{print "condition="$2}'`;
const gb = (mb) => `${(mb / 1024).toFixed(1)}`;
const rate = (b) => b == null ? "–" : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB/s` : `${Math.round(Math.max(0, b) / 1024)} KB/s`;
let limits = { rows: [], at: 0, tried: 0 }; // limit Claude & Antigravity, diambil tiap 5 menit
const SPIN = [..."⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"];
const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`; };
let syncedAt = 0; // refresh GitHub manual terakhir yang berhasil
let fetchedAt = {}; // jam fetch terakhir yang berhasil per repo
// Fetch saja: memperbarui ref remote tanpa menyentuh file yang sedang dikerjakan worker.
const fetchRepo = async (repo) => {
  const r = await exec("env", ["GIT_TERMINAL_PROMPT=0", "git", "-C", shared("rio.data")?.folders?.[repo] ?? "", "fetch", "--all", "--prune", "--quiet"], { timeout: 45000 });
  if (r.code !== 0) throw new Error(r.stderr);
  fetchedAt = { ...fetchedAt, [repo]: Date.now() };
};
// Isi panel kanan yang lagi kelihatan ("board", "files", ...), atau null kalau panelnya disembunyikan.
const sideShown = (node = layout()) => {
  if (!node || node.hidden) return null;
  if (node.id === "side") return node.active ?? node.children?.[0]?.id;
  for (const child of node.children ?? []) { const found = sideShown(child); if (found) return found; }
  return null;
};
const prayerNow = () => { prayer.use(shared("rio.jadwal")); return prayer.today(shared("rio.city")); };
// Ambil jadwal Kemenag dan simpan; dipakai jam di bar, notifikasi, dan dialog.
const fetchOfficial = async (place, y, m, d) => {
  const found = await online.official(place, y, m, d);
  if (found) setShared("rio.jadwal", Object.fromEntries([...Object.entries(shared("rio.jadwal") ?? {}), [prayer.key(y, m, d, place), found]].slice(-60)));
  return found;
};
let officialTried = 0;
const syncToday = async () => {
  const place = prayer.city(shared("rio.city")), x = new Date(Date.now() + place[3] * 3600000);
  const ymd = [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()];
  if (shared("rio.jadwal")?.[prayer.key(...ymd, place)] || Date.now() - officialTried < 600000) return;
  officialTried = Date.now();
  try { await fetchOfficial(place, ...ymd); } catch { /* tetap pakai hitungan sendiri */ }
};
const waitText = (min) => min >= 60 ? `in ${Math.floor(min / 60)}h ${min % 60}m` : `in ${min}m`;
const dayLabel = (d = new Date()) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]}, ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Nilai tersimpan tetap bahasa Indonesia (dipakai rio.py dan chat); yang diterjemahkan cuma tampilannya.
const LABEL = { ide: "idea", siap: "ready", dikerjakan: "in progress", "perlu dijawab": "needs answer", selesai: "done", putusan: "decision", lainnya: "other", mati: "off" };
const en = (v) => LABEL[v] ?? v;
const OPTION = { gas: "go", "detailkan dulu": "add detail first", setuju: "approve", tolak: "reject", jelaskan: "explain" };
// Sekali per 6 jam; kalau gagal, hasil terakhir (atau hitungan sendiri) tetap dipakai.
const syncHijri = async () => {
  const last = shared("rio.hijri");
  if (last?.v === 2 && shared("rio.libur") && Date.now() - last.tried < 6 * 3600000) return;
  setShared("rio.hijri", { ...last, v: 2, tried: Date.now() });
  try {
    const r = await exec("curl", ["-fsS", "--max-time", "20", hijri.SOURCE], { timeout: 30000 });
    const starts = r.code === 0 ? hijri.parseOfficial(r.stdout) : {};
    if (r.code === 0) setShared("rio.libur", holidays.parse(r.stdout));
    if (Object.keys(starts).length) setShared("rio.hijri", { starts, v: 2, at: Date.now(), tried: Date.now() });
  } catch { /* dicoba lagi 6 jam lagi */ }
};
// Satu panel git per project; id-nya harus sama dengan yang dibuat setup.py di layout.
const gitId = (name) => `git-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
const repos = (d) => (d.projects ?? []).map((p) => [gitId(p), p]);
let hwAt = 0; // jam sampel hardware terakhir
let hwLog = []; // dipakai bersama semua salinan, jadi grafik nggak reset saat ganti tampilan
const spark = (values, color) => {
  const points = values.map((v, i) => [HW_W - (values.length - 1 - i) * HW_W / (HW_N - 1), HW_H - 1 - Math.min(100, Math.max(0, v ?? 0)) / 100 * (HW_H - 2)]);
  const chart = div().relative().w(HW_W).h(HW_H).flex_none().border_b_1().border_color(C().border);
  if (points.length < 2) return chart;
  const path = PathBuilder.stroke(1.5).move_to(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) path.line_to(x, y);
  return chart.child(window.paint_path(path.build(), color).absolute().top(0).left(0).size_full());
};
const pomoState = () => pomo.fresh(shared("rio.pomo"), today());
const liveWorkers = (d) => d.workers.filter((w) => w.live && w.status !== "dropped");
// Menu Git cuma nampilin repo yang worker-nya lagi nyala.
const openRepos = (d) => repos(d).filter(([, repo]) => liveWorkers(d).some((w) => w.project === repo));

// Kolom worker: status agent yang sedang jalan lebih dipercaya daripada laporan terakhirnya,
// karena tugas lanjutan sering dikirim tanpa worker mengubah statusnya dari "done".
const lane = (w) => w.status === "dropped" ? "dropped" : w.agent === "blocked" || w.status === "needs_decision" ? "needs_decision"
  : w.agent === "working" ? "working" : w.status;

function stateOf(w) {
  const c = C();
  if (!w.live) return ["off", c.dim];
  if (w.status === "needs_decision") return ["decision", c.lime];
  if (w.agent === "blocked") return ["permission", c.orange];
  if (w.agent === "working") return ["working", c.violet];
  if (w.status === "done") return ["done", c.green];
  return ["idle", c.muted];
}

export default class Rio extends View {
  init(_props, cx) {
    this.view = props()?.view ?? (props()?.pane ? "panehead" : "inbox");
    this.sel = props()?.id ?? null;
    this.on = props()?.on;
    this.filter = "semua";
    this.scope = null;
    this.sideTab = "ringkas";
    this.draft = "";
    if (!["explorer", "bar", "switch", "gitpick", "pomo", "panehead", "sholat"].includes(this.view)) {
      this.input = InputState.new({ value: "", placeholder: "Message Rio… (Enter to send)" });
      this.input.on("change", (_e, cx) => { this.draft = this.input.value(); cx.notify(); });
      this.input.on("submit", (_e, cx) => this.submit(cx));
    }
    if (this.view === "plan") {
      this.planInput = InputState.new({ value: "", placeholder: "Write a plan… (Enter to save)" });
      this.planInput.on("submit", (_e, cx) => this.savePlan(cx));
    }
    if (this.view === "pomo") this.initDurations();
    this.mode = props()?.mode ?? "tokens";
    if (this.view === "stats") cx.spawn((cx) => this.fetchActivity(cx));
    if (this.view === "side") { cx.timer.every(300000, (cx) => cx.spawn((cx) => this.fetchActivity(cx))); cx.spawn((cx) => this.fetchActivity(cx)); }
    // bar (layout Rio) dan switch (layout Terminal) menjalankan timer; dialog cuma menggambar ulang.
    if (["bar", "switch", "pomo"].includes(this.view)) cx.timer.every(1000, (cx) => this.tick(cx));
    if (this.view === "explorer") cx.timer.every(200, (cx) => this.sample(cx));
    if (this.view === "explorer") { cx.timer.every(100, (cx) => this.animate(cx)); cx.timer.every(30000, (cx) => this.fetchLimits(cx)); this.fetchLimits(cx); }
    if (this.view === "gitpick") { cx.timer.every(100, (cx) => this.animate(cx)); cx.timer.every(2000, (cx) => cx.notify()); }
    if (this.view === "side") cx.timer.every(180, (cx) => { if (checking() || appWindow()?.visible === false) return; this.twinkle = (this.twinkle ?? 0) + 1; cx.notify(); });
    // Hanya bar yang mengambil data; salinan lain membaca hasilnya lewat shared().
    if (this.view === "bar") { cx.timer.every(600000, (cx) => cx.spawn(syncHijri)); cx.spawn(syncHijri); }
    if (this.view === "bar") { cx.timer.every(30000, (cx) => cx.spawn(syncToday)); cx.spawn(syncToday); }
    if (this.view === "bar") { cx.timer.every(60000, (cx) => cx.spawn(syncJoke)); cx.spawn(syncJoke); }
    if (this.view === "sholat") {
      cx.timer.every(100, (cx) => this.animate(cx));
      this.cityInput = InputState.new({ value: "", placeholder: "Search city or district… (Enter)" });
      this.cityInput.on("submit", (_e, cx) => this.findCity(cx));
    }
    if (this.view === "bar") cx.timer.every(200, (cx) => { this.closeIdleRepo(); const now = sideShown(); if (now !== this.sideNow) { this.sideNow = now; cx.notify(); } });
    if (this.view === "bar") { cx.timer.every(3000, (cx) => this.refresh(cx)); cx.timer.every(60000, (cx) => this.fetchRepos(cx)); this.refresh(cx); this.fetchRepos(cx); }
  }

  tick(cx) {
    if (checking()) return;
    let s = pomoState();
    if (this.view !== "pomo") {
      prayer.use(shared("rio.jadwal"));
      const adzan = shared("rio.adzan.off") ? null : prayer.due(shared("rio.city"));
      // Disimpan di shared supaya bar dan switch nggak mengabari dua kali.
      if (adzan && shared("rio.adzan") !== adzan.key) {
        setShared("rio.adzan", adzan.key);
        notify({ title: `${prayer.label(adzan.name)} time 🕌`, body: `${prayer.hm(adzan.at)} ${adzan.zone} · ${adzan.city} and surroundings`, level: "success" });
      }
      const [next, event] = pomo.advance(s, Date.now());
      if (event) {
        setShared("rio.pomo", s = next);
        notify(event === "focus-done" ? { title: "Focus done 🍅", body: `Take a ${s.rest} minute break.`, level: "success" }
          : { title: "Break is over", body: "Click Pomodoro to start focusing again.", level: "warning" });
      }
    }
    const shown = `${JSON.stringify(s)}|${pomo.clock(pomo.remaining(s, Date.now()))}|${hhmm(Date.now())}|${shared("rio.city")}`;
    if (shown !== this.pomoShown) { this.pomoShown = shown; cx.notify(); }
  }

  // Tombol menu: sisa waktu kelihatan tanpa membuka dialog.
  pomoChip() {
    const c = C(), s = pomoState();
    const color = s.left ? c.orange : s.phase === "focus" ? c.lime : s.phase === "rest" ? c.cyan : null;
    const label = s.phase === "idle" ? "🍅 Pomodoro" : `🍅 ${s.left ? "Paused" : s.phase === "focus" ? "Focus" : "Break"} ${pomo.clock(pomo.remaining(s, Date.now()))}`;
    return h_flex().id("nav-pomo").h(24).px(9).items_center().rounded(12).flex_none().cursor_pointer().hover((st) => st.opacity(0.8))
      .bg(color ?? c.raised).text_color(color ? c.accent_foreground : c.muted).font_family(MONO).text_size(11).font_semibold()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openOverlay({ mod: "rio", props: { view: "pomo" }, kind: "dialog", width: 520, height: 380 }))
      .child(label);
  }

  // Menit fokus/istirahat bisa diketik. Angka valid langsung tersimpan, teksnya dirapikan saat Enter/pindah.
  initDurations() {
    this.minutes = {};
    for (const [key, max] of Object.entries(POMO_MAX)) {
      const input = this.minutes[key] = InputState.new({ value: String(pomoState()[key]) });
      input.on("change", (_e, cx) => {
        const n = Number(input.value().trim());
        if (!Number.isInteger(n) || n < 1) return;
        setShared("rio.pomo", { ...pomoState(), [key]: Math.min(max, n) });
        cx.notify();
      });
      const tidy = (_e, cx) => { input.set_value(String(pomoState()[key])); cx.notify(); };
      input.on("submit", tidy);
      input.on("blur", tidy);
    }
  }

  pomodoro() {
    const c = C(), s = pomoState(), idle = s.phase === "idle", running = !idle && !s.left;
    const save = (next) => (_e, cx) => {
      const state = next(pomoState());
      setShared("rio.pomo", state);
      for (const [key, input] of Object.entries(this.minutes)) if (input.value() !== String(state[key])) input.set_value(String(state[key]));
      cx.notify();
    };
    const color = s.left ? c.orange : s.phase === "rest" ? c.cyan : c.lime;
    const preset = (focus, rest) => button(`preset-${focus}`, `${focus}/${rest}`, save((p) => ({ ...p, focus, rest })),
      s.focus === focus && s.rest === rest ? { color: c.lime, filled: true } : {});
    const stepper = (key, label, step) => h_flex().gap(6).items_center()
      .child(div().w(84).child(mono(label, 11)))
      .child(button(`dec-${key}`, "−", save((p) => ({ ...p, [key]: Math.max(1, p[key] - step) }))))
      .child(Input.new(this.minutes[key]).w(64).h(30).px(8).border_2().border_color(c.input).bg(c.background).font_family(MONO).text_size(13).text_color(c.foreground))
      .child(button(`inc-${key}`, "+", save((p) => ({ ...p, [key]: Math.min(POMO_MAX[key], p[key] + step) }))))
      .child(mono("min", 11));
    const body = v_flex().p(16).gap(12).items_center()
      .child(text(pomo.clock(pomo.remaining(s, Date.now())), 56, color).font_semibold().font_family(MONO))
      .child(h_flex().gap(8)
        .child(running ? button("p-pause", "❚❚ PAUSE", save((p) => pomo.pause(p, Date.now())), { color: c.orange })
          : button("p-start", idle ? "▶ START" : "▶ RESUME", save((p) => pomo.start(p, Date.now())), { color: c.lime, filled: true }))
        .when(!idle, (el) => el.child(button("p-reset", "↺ RESET", save(pomo.reset)))))
      .when(idle, (el) => el.child(h_flex().gap(6).child(preset(25, 5)).child(preset(50, 10)))
        .child(stepper("focus", "FOCUS", 5)).child(stepper("rest", "BREAK", 1)))
      .when(!idle, (el) => el.child(mono(`focus ${s.focus} min · break ${s.rest} min`, 11)));
    const state = idle ? "Ready to start" : s.left ? "Paused" : s.phase === "focus" ? "Focusing" : "On break";
    return this.frame("POMODORO", state, color, [["TODAY", s.count, c.lime]], body);
  }

  // Cuma explorer yang mengukur, dan cuma menggambar ulang dirinya sendiri.
  sample(cx) {
    if (checking() || this.sampling || appWindow()?.visible === false) return;
    this.sampling = true;
    cx.spawn(async (cx) => {
      let ok = false;
      try {
        const r = await exec("sh", ["-c", HW_SH], { timeout: 10000 });
        const point = Object.fromEntries(r.stdout.trim().split("\n").map((l) => l.split("=")).map(([k, v]) => [k, Number(v)]));
        if (point.cpu != null) { hwLog = [...hwLog, point].slice(-HW_N); hwAt = Date.now(); ok = true; }
      } catch { /* dikabari lewat toast kalau diminta */ }
      if (Date.now() - health.at > 60000 || this.hwAsked) {
        try {
          const r = await exec("sh", ["-c", HEALTH_SH], { timeout: 10000 });
          health = { at: Date.now(), ...Object.fromEntries(r.stdout.trim().split("\n").filter(Boolean).map((l) => l.split("="))) };
        } catch { health = { ...health, at: Date.now() }; }
      }
      this.sampling = false;
      if (this.hwAsked) this.showToast(ok, ok ? "Hardware updated" : "Failed to read hardware", "hardware");
      else if (!ok && !this.hwFailed) this.showToast(false, "Failed to read hardware", "hardware"); // sekali saja
      this.hwAsked = false;
      this.hwFailed = !ok;
      cx.notify();
    });
  }

  // Putar ikon loading selama mengambil data, lalu hapus toast setelah waktunya habis.
  animate(cx) {
    const expired = this.toast && Date.now() > this.toast.until;
    if (expired) this.toast = null;
    const fetched = JSON.stringify(fetchedAt), changed = fetched !== this.fetchedShown; // hasil auto fetch dari bar
    this.fetchedShown = fetched;
    if (this.searching || this.syncing || this.asking || this.hwAsked || (this.view === "explorer" && !hwAt)) this.spin = ((this.spin ?? 0) + 1) % SPIN.length;
    else if (!expired && !changed) return;
    cx.notify();
  }

  showToast(ok, message, at) { this.toast = { ok, message, at, until: Date.now() + 3000 }; }

  // Muncul di bagian yang di-refresh saja, nggak nutupin bagian lain.
  toastView(pos) {
    const c = C(), t = this.toast;
    return pos(div().absolute().left(12).right(12).flex().justify_center())
      .child(div().px(14).py(8).rounded(18).bg(t.ok ? c.lime : c.orange).text_color(c.accent_foreground).text_size(12).font_semibold()
        .child(`${t.ok ? "✓" : "✕"} ${t.message}`));
  }

  fetchLimits(cx, force) {
    if (force) this.askedByUser = true; // kalau fetch otomatis lagi jalan, hasilnya tetap dikabari
    if (checking() || this.asking || (!force && Date.now() - limits.tried < 300000)) return;
    this.asking = true;
    limits = { ...limits, tried: Date.now() };
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", [`${home()}/rio/scripts/usage.py`], { timeout: 70000 });
        if (r.code !== 0) throw new Error(r.stderr);
        const next = JSON.parse(r.stdout);
        // Sumber yang gagal tetap pakai angka terakhirnya.
        const rows = [...next.rows, ...limits.rows.filter((old) => !next.rows.some((n) => n.name === old.name))];
        limits = { ...limits, rows, at: next.rows.length ? Date.now() : limits.at, error: next.errors.join("; ") };
      } catch (e) { limits = { ...limits, error: String(e.message ?? e).slice(-150) }; }
      this.asking = false;
      if (this.askedByUser) this.showToast(!limits.error, limits.error ? "Failed to fetch usage" : "Usage updated", "usage");
      this.askedByUser = false;
      cx.notify();
    });
  }

  usage() {
    const c = C();
    const day = (ms) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(ms).getDay()];
    const meter = (label, w, reset) => {
      const pct = w ? Math.round(w.pct) : null;
      const color = pct >= 90 ? c.orange : pct >= 70 ? c.pink : c.lime;
      return v_flex().w(HW_W).gap(3)
        .child(h_flex().child(div().flex_1().child(mono(label, 10))).child(mono(pct == null ? "–" : `${pct}%`, 11, c.foreground)))
        .child(div().w(HW_W).h(4).bg(c.raised).child(div().h(4).w(Math.round(HW_W * Math.min(100, pct ?? 0) / 100)).bg(color)))
        .child(mono(w?.resets ? `reset ${reset(w.resets)}` : " ", 9, c.dim));
    };
    return v_flex().relative().px(10).py(8).gap(6).border_t_1().border_color(c.border)
      .child(h_flex().gap(8).items_center().child(mono("USAGE (used)", 11))
        .child(div().flex_1().child(mono(this.asking ? "loading…" : limits.at ? `update ${hhmm(limits.at)}` : "", 10, this.asking ? c.lime : c.dim)))
        .child(button("usage-refresh", this.asking ? SPIN[this.spin ?? 0] : "↻", (_e, cx) => this.fetchLimits(cx, true))))
      .children(limits.rows.map((row) => v_flex().gap(2).child(mono(row.name, 11, c.foreground))
        .child(h_flex().gap(10).child(meter("5 hours", row.h5, hhmm)).child(meter("week", row.week, (ms) => `${day(ms)} ${hhmm(ms)}`)))))
      .when(Boolean(limits.error), (el) => el.child(mono(limits.error, 9, c.orange).truncate()))
      .when(this.toast?.at === "usage", (el) => el.child(this.toastView((v) => v.bottom(8))));
  }

  fetchRepos(cx) {
    if (checking() || this.fetching) return;
    this.fetching = true;
    cx.spawn(async () => {
      for (const [, repo] of repos(this.data())) {
        try {
          await fetchRepo(repo);
          this.fetchFailed = { ...this.fetchFailed, [repo]: false };
        } catch (e) {
          if (!this.fetchFailed?.[repo]) notify({ title: `Fetch ${repo} failed`, body: String(e.message ?? e).slice(-200), level: "error" });
          this.fetchFailed = { ...this.fetchFailed, [repo]: true };
        }
      }
      this.fetching = false;
    });
  }

  refreshHardware(cx) {
    this.hwAsked = true;
    this.toast = null;
    this.sample(cx); // kalau pengukuran lagi jalan, hasilnya yang dipakai
    cx.notify();
  }

  hardware() {
    const c = C(), history = hwLog, last = history[history.length - 1];
    const pct = (v) => v == null ? "–" : `${Math.round(v)}%`;
    const cell = (label, value, chart, note) => v_flex().w(HW_W).gap(3)
      .child(h_flex().child(div().flex_1().child(mono(label, 10))).child(mono(value, 11, c.foreground)))
      .child(chart)
      .when(Boolean(note), (el) => el.child(mono(note, 9, c.dim)));
    return v_flex().relative().px(10).py(8).gap(8).border_t_1().border_color(c.border)
      .child(h_flex().gap(8).items_center().child(mono("HARDWARE", 11))
        .child(div().flex_1().child(mono(this.hwAsked || !hwAt ? "loading…" : `update ${hhmm(hwAt)}`, 10, this.hwAsked || !hwAt ? c.lime : c.dim)))
        .child(button("hw-refresh", this.hwAsked || !hwAt ? SPIN[this.spin ?? 0] : "↻", (_e, cx) => this.refreshHardware(cx))))
      .child(h_flex().flex_wrap().gap(10).items_start()
        .children(HW.map(([key, label, color]) => cell(label, pct(last?.[key]), spark(history.map((p) => p[key]), c[color]))))
        .child(cell("SWAP", last?.swap == null ? "–" : `${gb(last.swap)} GB`,
          spark(history.map((p) => p.swaptotal ? 100 * p.swap / p.swaptotal : 0), c.pink), last?.swaptotal != null && `of ${gb(last.swaptotal)} GB`))
        .when(last?.batt != null, (el) => el.child(cell(last.ac ? "BATTERY ⚡" : "BATTERY", pct(last.batt),
          v_flex().w(HW_W).h(HW_H).justify_center().child(div().w(HW_W).h(8).bg(c.raised)
            .child(div().h(8).w(Math.round(HW_W * last.batt / 100)).bg(last.batt <= 20 && !last.ac ? c.orange : c.green))),
          health.max && `health ${health.max}% · ${health.cycle}x`)))
        .children([["NET ↓", "rx", c.cyan], ["NET ↑", "tx", c.lime]].map(([label, key, color]) => {
          // Skala mengikuti puncak 1 menit terakhir, minimal 100 KB/s supaya trafik kecil nggak kelihatan heboh.
          const peak = Math.max(102400, ...history.map((p) => p[key] ?? 0));
          return cell(label, rate(last?.[key]), spark(history.map((p) => 100 * (p[key] ?? 0) / peak), color), `peak ${rate(peak)}`);
        })))
      .when(this.toast?.at === "hardware", (el) => el.child(this.toastView((v) => v.bottom(8))));
  }

  data() { return shared("rio.data") ?? EMPTY; }

  refresh(cx) {
    if (checking() || this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", [`${home()}/rio/scripts/rio.py`, "snapshot"], { timeout: 60000 });
        if (r.code !== 0) throw new Error(r.stderr);
        const next = JSON.parse(r.stdout);
        this.announce(next);
        setShared("rio.data", next);
      } catch (e) {
        if (!this.failed) notify({ title: "Could not read Rio data", body: String(e.message ?? e).slice(-200), level: "error" });
        this.failed = true;
      }
      this.busy = false;
      cx.notify();
    });
  }

  announce(d) {
    const keys = [...decisions(d).map((i) => `${i.id}:${i.title}`), ...d.workers.filter((w) => w.status === "done").map((w) => `${w.name} done`)];
    if (this.seen) for (const k of keys.filter((k) => !this.seen.includes(k)).slice(0, 3)) {
      notify({ title: k.endsWith(" done") ? "Worker done" : "Rio is waiting for you", body: k });
    }
    this.seen = keys;
  }

  send(message, cx) {
    cx.spawn(async (cx) => { await sendRio(this.data(), message); cx.notify(); });
  }

  submit(cx) {
    const body = this.draft.trim();
    if (!body) return;
    const prefix = this.target ? `[${this.target}] ` : "";
    this.draft = "";
    this.input.set_value("");
    this.send(prefix + body, cx);
  }

  set(key, value, cx) { this[key] = value; cx.notify(); }

  composer(label) {
    const c = C();
    return v_flex().gap(6).p(10).border_t_1().border_color(c.border)
      .child(mono(`SEND TO RIO${label ? ` · ${label}` : ""}`, 11, c.lime))
      .child(Input.new(this.input).h(36).px(10).border_2().border_color(c.input).bg(c.background).text_size(13).text_color(c.foreground));
  }

  // Repo yang lagi dibuka tapi worker-nya sudah mati diganti repo lain, atau balik ke Worker.
  closeIdleRepo() {
    const d = shared("rio.data"), now = sideShown();
    if (checking() || !d || !now?.startsWith("git-")) return;
    const open = openRepos(d);
    if (!open.some(([id]) => id === now)) run("layout.select", { stack: "side", child: open[0]?.[0] ?? "board" });
  }

  // ---------- tab bar ----------
  bar() {
    const c = C(), d = this.data();
    const tab = spaces().flatMap((s) => s.tabs.map((t) => ({ ...t, space: s }))).find((t) => t.active && t.space.active);
    const worker = d.workers.find((w) => w.name === tab?.name);
    const item = (view, label, count, onClick) => h_flex().id(`nav-${view}`).h(30).px(9).gap(5).items_center().flex_none()
      .cursor_pointer().hover((s) => s.bg(c.raised)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(onClick).child(text(label, 12, shown === view ? c.lime : c.muted))
      .when(count > 0, (el) => el.child(div().px(6).rounded(8).bg(c.lime).text_color(c.accent_foreground).text_size(10).font_semibold().child(String(count))));
    // Menu yang panelnya lagi dibuka dibingkai seperti kartu angka di board.
    const nav = (view, label, onClick) => shown === view ? div().flex_none().child(box(c.lime, item(view, label, 0, onClick).bg(c.raised), 3)) : item(view, label, 0, onClick);
    const active = sideShown();
    const shown = active === "board" ? "side" : active?.startsWith("git-") ? "git" : active;
    const side = (child) => { run("layout.show", { id: "side" }); run("layout.select", { stack: "side", child }); };
    return h_flex().size_full().px(10).gap(8).items_center().bg(c.chrome)
      .child(mono(worker?.name ?? "rio", 12, c.foreground))
      .child(mono(tab?.space.folder?.replace(home(), "~") ?? "", 11, c.dim))
      .child(worker ? tag(...stateOf(worker)) : tag(en(d.rioStatus ?? "…"), c.muted))
      .child(div().flex_1())
      .child(this.clockChip())
      .child(div().flex_1())
      .child(this.pomoChip())
      .child(item("inbox", "Inbox", decisions(d).length, () => dialog("inbox")))
      .child(item("pr", "PR", d.github.pr.length, () => dialog("pr")))
      .child(item("issue", "Issue", d.github.issue.length, () => dialog("issue")))
      .child(item("kanban", "Kanban", 0, () => dialog("kanban")))
      .child(item("plan", "Plan", (d.plans ?? []).filter((p) => p.status !== "done" && (p.status || !p.done)).length, () => dialog("plan")))
      .child(nav("files", "Files", () => side("files")))
      .child(nav("changes", "Changes", () => side("changes")))
      .when(openRepos(d).length > 0, (el) => el.child(nav("git", "Git", () => { const open = openRepos(d); side((open.find(([id]) => id === shared("rio.git")) ?? open[0])[0]); })))
      .child(nav("side", "Worker", () => side("board")))
      .child(item("hide", "⇥", 0, () => run("layout.toggle", { id: "side" })));
  }

  // Tanggal, jam, dan sholat berikutnya di tengah bar. Klik untuk jadwal lengkap dan ganti kota.
  clockChip() {
    const c = C(), p = prayerNow(), [name, at] = p.next;
    return h_flex().id("clock-chip").h(30).px(12).gap(10).items_center().flex_none().rounded(15).bg(c.raised).cursor_pointer().hover((s) => s.bg(c.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openOverlay({ mod: "rio", props: { view: "sholat" }, kind: "dialog", width: 660, height: 860 }))
      .child(mono(dayLabel(), 11))
      .child(mono(hhmm(Date.now()), 14, c.foreground))
      .child(mono(`${prayer.label(name)} ${prayer.hm(at)} · ${waitText(p.wait)}`, 11, p.wait <= 10 ? c.orange : c.lime));
  }

  // Kalender sebulan (Masehi + Hijriah). Klik tanggal untuk lihat jadwalnya.
  calendar(today, picked) {
    const c = C(), { y, m } = this.month ?? picked;
    const sync = shared("rio.hijri");
    const first = new Date(y, m - 1, 1).getDay(), length = new Date(y, m, 0).getDate();
    const go = (months) => (_e, cx) => { const x = new Date(y, m - 1 + months, 1); this.month = { y: x.getFullYear(), m: x.getMonth() + 1 }; cx.notify(); };
    const same = (a, d) => a.y === y && a.m === m && a.d === d;
    const from = hijri.hijri(y, m, 1), to = hijri.hijri(y, m, length);
    const range = from.month === to.month ? `${from.name} ${from.year} AH`
      : `${from.name}${from.year === to.year ? "" : ` ${from.year}`} – ${to.name} ${to.year} AH`;
    const cells = [...Array(first).fill(null), ...[...Array(length)].map((_, i) => i + 1)];
    const KIND = { libur: c.pink, cuti: c.orange, besar: c.cyan };
    const notes = (d) => holidays.on(y, m, d, shared("rio.libur"), hijri.hijri(y, m, d));
    const cell = (d, i) => {
      if (!d) return div().w(46).h(38).flex_none();
      const on = same(picked, d), now = same(today, d), found = notes(d);
      const red = found.some(([k]) => k === "libur") || i % 7 === 0;
      const mark = found[0] && KIND[found[0][0]];
      return v_flex().id(`day-${d}`).w(46).h(38).flex_none().items_center().justify_center().cursor_pointer()
        .border_2().border_color(on || now ? c.lime : mark ?? c.border).bg(on ? c.lime : c.raised).hover((s) => s.opacity(0.8))
        .on_click((_e, cx) => { this.day = { y, m, d }; this.month = { y, m }; cx.notify(); })
        .child(mono(String(d), 13, on ? c.accent_foreground : red ? c.pink : found[0]?.[0] === "cuti" ? c.orange : c.foreground))
        .child(mono(String(hijri.hijri(y, m, d).day), 9, on ? c.accent_foreground : c.muted));
    };
    return v_flex().w(346).flex_none().gap(4)
      .child(h_flex().gap(4).items_center()
        .child(button("year-prev", "«", go(-12))).child(button("month-prev", "‹", go(-1)))
        .child(v_flex().flex_1().items_center().child(mono(`${MONTHS_EN[m - 1]} ${y}`, 13, c.foreground)).child(mono(range, 9, c.lime)))
        .child(button("month-next", "›", go(1))).child(button("year-next", "»", go(12))))
      .child(h_flex().gap(4).children(DAYS_EN.map((d, i) => h_flex().w(46).flex_none().justify_center().child(mono(d.slice(0, 3), 9, i === 0 ? c.pink : c.muted)))))
      .children([...Array(Math.ceil(cells.length / 7))].map((_, w) => h_flex().gap(4)
        .children(cells.slice(w * 7, w * 7 + 7).map((d, i) => cell(d, i)))))
      .child(h_flex().gap(10).pt(2).children([["libur", "Public holiday"], ["cuti", "Joint leave"], ["besar", "Observance"]].map(([k, label]) =>
        h_flex().gap(4).items_center().child(div().w(8).h(8).bg(KIND[k])).child(mono(label, 9)))))
      .child(v_flex().gap(2).children([...Array(length)].flatMap((_, i) => notes(i + 1).map(([k, name], n) =>
        h_flex().id(`note-${i}-${n}`).gap(8).items_start().cursor_pointer().hover((s) => s.bg(c.raised))
          .on_click((_e, cx) => { this.day = { y, m, d: i + 1 }; this.month = { y, m }; cx.notify(); })
          .child(div().w(44).flex_none().child(mono(`${MONTHS_EN[m - 1].slice(0, 3)} ${i + 1}`, 10, KIND[k])))
          .child(div().flex_1().min_w(0).child(mono(`${k === "cuti" ? "Joint leave: " : ""}${name}`, 10, c.foreground)))))))
      .child(mono(sync?.at ? `Hijri dates auto-synced · checked ${new Date(sync.at).getDate()}/${new Date(sync.at).getMonth() + 1} ${hhmm(sync.at)}` : "Hijri dates still use local calculation", 9, sync?.at ? c.dim : c.orange))
      .child(h_flex().child(button("day-today", "BACK TO TODAY", (_e, cx) => { this.day = null; this.month = null; cx.notify(); }, { color: c.lime })));
  }

  findCity(cx) {
    const query = this.cityInput.value().trim();
    if (!query || this.searching) return;
    this.searching = true;
    this.toast = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.found = await online.searchPlaces(query);
        if (!this.found.length) this.showToast(false, `"${query}" not found`, "sholat");
      } catch {
        this.showToast(false, "City search failed, check your internet", "sholat");
      }
      this.searching = false;
      cx.notify();
    });
  }

  refreshSchedule(place, y, m, d, cx) {
    if (this.syncing) return;
    this.syncing = true;
    this.toast = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const found = await fetchOfficial(place, y, m, d);
        this.showToast(Boolean(found), found ? "Kemenag schedule fetched" : "This area is not in Kemenag data", "sholat");
      } catch {
        this.showToast(false, "Fetch failed, check your internet", "sholat");
      }
      this.syncing = false;
      cx.notify();
    });
  }

  sholat() {
    hijri.use(shared("rio.hijri")?.starts); // sebelum tanggal Hijriah mana pun dihitung
    prayer.use(shared("rio.jadwal"));
    const c = C(), p = prayerNow(), local = new Date(Date.now() + prayer.city(p.city)[3] * 3600000);
    const today = { y: local.getUTCFullYear(), m: local.getUTCMonth() + 1, d: local.getUTCDate() };
    const picked = this.day ?? today, { y, m, d } = picked;
    const isToday = y === today.y && m === today.m && d === today.d;
    const place = prayer.city(shared("rio.city")), list = prayer.times(y, m, d, place);
    const real = shared("rio.jadwal")?.[prayer.key(y, m, d, place)];
    const gap = real && Math.max(...prayer.computed(y, m, d, place).map(([n, t]) => Math.abs(t - real.times[n])));
    const next = isToday ? p.next[0] : null;
    const rows = v_flex().flex_1().min_w(0).gap(4)
      .child(v_flex().gap(2).pb(4)
        .child(mono(`${DAYS_EN[new Date(y, m - 1, d).getDay()]}, ${MONTHS_EN[m - 1]} ${d}, ${y} CE`, 13, c.foreground))
        .child(mono(hijri.label(hijri.hijri(y, m, d)), 12, c.lime))
        .children(holidays.on(y, m, d, shared("rio.libur"), hijri.hijri(y, m, d)).map(([k, name]) => div().w(240).child(text(
          `${k === "libur" ? "Public holiday" : k === "cuti" ? "Joint leave" : "Observance"}: ${name}`, 12, k === "libur" ? c.pink : k === "cuti" ? c.orange : c.cyan).font_semibold()))))
      .child(h_flex().w(240).gap(8).items_center()
        .child(v_flex().flex_1().min_w(0)
          .child(mono(this.syncing ? "loading…" : real ? `Kemenag · updated ${hhmm(real.at)}` : "local calculation", 10, this.syncing || real ? c.lime : c.orange))
          .child(mono(real ? (gap ? `differs from local by up to ${gap} min` : "matches local calculation") : "click ↻ to check", 9, c.dim)))
        .child(button("sholat-refresh", this.syncing ? SPIN[this.spin ?? 0] : "↻", (_e, cx) => this.refreshSchedule(place, y, m, d, cx))))
      .children(list.map(([name, at]) => h_flex().w(240).h(28).px(10).items_center().border_2()
        .border_color(name === next ? c.lime : c.border).bg(c.raised)
        .child(div().flex_1().child(mono(prayer.label(name), 12, name === next ? c.lime : c.foreground)))
        .child(mono(prayer.hm(at), 13, name === next ? c.lime : c.foreground))))
      .child(h_flex().pt(4).child(button("adzan-toggle", shared("rio.adzan.off") ? "NOTIFICATIONS: OFF" : "NOTIFICATIONS: ON",
        (_e, cx) => { setShared("rio.adzan.off", !shared("rio.adzan.off")); cx.notify(); }, shared("rio.adzan.off") ? {} : { color: c.lime })));
    const choose = (value) => (_e, cx) => { setShared("rio.city", value); officialTried = 0; this.found = null; cx.spawn(syncToday); cx.notify(); };
    const cities = h_flex().flex_wrap().gap(6).children(prayer.CITIES.map(([name]) =>
      button(`city-${name}`, name, choose(name), name === shared("rio.city") || (name === "Jakarta" && !shared("rio.city")) ? { color: c.lime, filled: true } : {})));
    const search = v_flex().gap(6)
      .child(h_flex().gap(6).items_center()
        .child(Input.new(this.cityInput).flex_1().min_w(0).h(30).px(10).border_2().border_color(c.input).bg(c.background).text_size(13).text_color(c.foreground))
        .child(button("city-search", this.searching ? SPIN[this.spin ?? 0] : "SEARCH", (_e, cx) => this.findCity(cx), { color: c.lime })))
      .when(Boolean(this.found?.length), (el) => el.child(h_flex().flex_wrap().gap(6).children(this.found.map((f, i) =>
        button(`found-${i}`, `${f[0]} · ${f[4]}`, choose(f), { color: c.cyan })))));
    const dialogBody = this.frame("PRAYER TIMES", `${p.city}${place[4] ? ` · ${place[4]}` : ""} · ${p.zone} (GMT+${place[3]})`, c.lime, [],
      v_flex().id("sholat-body").size_full().min_h(0).overflow_y_scrollbar().p(12).gap(8)
        .child(h_flex().gap(20).items_start().child(this.calendar(today, picked)).child(rows))
        .child(section("01", "CHOOSE CITY")).child(search).child(cities)
        .child(v_flex().pt(4).gap(1)
          .child(mono("DATA SOURCES", 9, c.muted))
          .child(mono("Schedule: Kemenag via api.myquran.com (fallback: local calculation)", 9, c.dim))
          .child(mono("City search: open-meteo.com · Hijri: Google holiday calendar", 9, c.dim))
          .child(mono("Holidays: 2026–2027 joint ministerial decree (setneg.go.id), other years Google", 9, c.dim))));
    return div().size_full().relative().child(dialogBody).when(this.toast?.at === "sholat", (el) => el.child(this.toastView((v) => v.bottom(14))));
  }

  // Saklar tampilan; dipakai explorer Rio dan layout terminal-rio.
  switcher(active) {
    const c = C();
    const side = (id, label, name) => h_flex().id(`switch-${id}`).h(24).px(9).items_center().rounded(12).flex_none()
      .bg(active === id ? c.lime : c.raised).text_color(active === id ? c.accent_foreground : c.muted)
      .font_family(MONO).text_size(10).font_semibold().cursor_pointer().hover((s) => s.opacity(0.8))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (active !== id) run("layout.switch", { name }); }).child(label);
    return h_flex().p(2).gap(2).rounded(14).border_1().border_color(c.input).bg(c.raised).flex_none()
      .child(side("rio", "RIO", "rio")).child(side("terminal", "TERMINAL", "terminal-rio"));
  }

  // Pilihan repo di atas panel git.
  // Header tiap pane saat tab terbelah. Tombol tutup cuma ada di pane diff, supaya terminal nggak ketutup.
  paneHead() {
    const c = C(), pane = props().pane, p = panes().find((x) => x.pane === pane);
    if (!p) return div();
    const diff = p.mod === "git-diff";
    return h_flex().id(`head-${pane}`).size_full().px(10).gap(8).items_center().bg(c.background).border_b_1().border_color(c.border)
      .on_click(() => run("pane.focus", { pane }))
      .child(div().flex_1().min_w(0).child(mono(diff ? "DIFF" : p.name || p.title || "terminal", 11).truncate()))
      .when(diff, (el) => el.child(button(`close-${pane}`, "× Close diff", (_e, cx) => { cx.stop_propagation(); run("pane.close", { pane }); }, { color: c.orange, filled: true })));
  }

  gitPick() {
    const c = C(), repo = repos(this.data()).find(([id]) => id === this.on)?.[1], t = this.toast;
    return h_flex().size_full().px(10).gap(6).items_center().bg(c.background).border_b_1().border_color(c.border)
      .child(mono("REPO", 11))
      .children(openRepos(this.data()).map(([id, label]) =>
        button(`pick-${id}`, label, () => { setShared("rio.git", id); run("layout.select", { stack: "side", child: id }); },
          this.on === id ? { color: c.lime, filled: true } : {})))
      .child(div().flex_1())
      .child(t ? div().px(10).py(3).rounded(12).bg(t.ok ? c.lime : c.orange).text_color(c.accent_foreground).text_size(11).font_semibold().child(`${t.ok ? "✓" : "✕"} ${t.message}`)
        : mono(this.syncing ? "loading…" : fetchedAt[repo] ? `update ${hhmm(fetchedAt[repo])}` : "", 10, this.syncing ? c.lime : c.dim))
      .child(button("git-refresh", this.syncing ? SPIN[this.spin ?? 0] : "↻", (_e, cx) => this.refreshRepo(repo, cx)));
  }

  refreshRepo(repo, cx) {
    if (this.syncing || !repo) return;
    this.syncing = true;
    this.toast = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let ok = false;
      try { await fetchRepo(repo); ok = true; } catch { /* dikabari lewat toast */ }
      this.syncing = false;
      this.showToast(ok, ok ? "Git updated" : "Git fetch failed");
      cx.notify();
    });
  }

  // ---------- explorer ----------
  explorer() {
    const c = C(), d = this.data();
    const space = spaces().find((s) => s.name === "rio");
    const tabs = spaces().flatMap((s) => s.tabs.map((t) => ({ ...t, shown: s.active && t.active })));
    const row = (id, name, line, state, meta, shown, hot, onClick) => v_flex().id(id).gap(1).px(10).py(5).flex_none().cursor_pointer()
      .border_l_2().border_color(shown || hot ? c.lime : c.chrome).bg(shown ? c.raised : c.chrome).hover((s) => s.bg(c.hover))
      .on_click(onClick)
      .child(h_flex().gap(6).child(div().flex_1().min_w(0).child(mono(name, 12, c.foreground).truncate()))
        .when(shown, (el) => el.child(tag("open", c.lime, true)))
        .child(state))
      .child(text(line, 11, c.muted).truncate())
      .when(Boolean(meta), (el) => el.child(mono(meta, 9, c.dim).truncate()));
    const rioTab = space?.tabs.find((t) => !d.workers.some((w) => w.name === t.name));
    const waiting = decisions(d).length;
    const updated = Math.max(syncedAt, (d.github.at ?? 0) * 1000);
    return v_flex().size_full().relative().bg(c.chrome)
      .child(div().h(42))
      .child(h_flex().px(10).pb(6).gap(8).items_center().child(mono("EXPLORER", 11)).child(div().flex_1().child(mono(this.syncing ? "loading…" : updated ? `update ${hhmm(updated)}` : "", 10, this.syncing ? c.lime : c.dim)))
        .child(mono(`DECISIONS ${waiting}`, 11, waiting ? c.orange : c.dim))
        .child(button("new-rio", this.syncing ? SPIN[this.spin ?? 0] : "↻", (_e, cx) => this.refreshHint(cx))))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar()
        .child(row("x-rio", "rio", "Coordinator", tag(en(d.rioStatus ?? "…"), c.muted), "", tabs.some((t) => t.shown && t.id === rioTab?.id), false,
          () => { if (d.rio) run("agent.focus", { terminal: d.rio }); }))
        .children(d.workers.filter((w) => w.status !== "dropped").map((w) => row(`x-${w.name}`, w.name, w.title,
          tag(...stateOf(w)), `${w.project} · ${w.phase === "ship" ? "ship" : "build"}`, tabs.some((t) => t.shown && t.name === w.name), w.status === "needs_decision",
          () => { if (w.live) run("agent.focus", { terminal: w.terminal }); else dialog("session", { id: w.name }); }))))
      .child(this.usage())
      .child(this.hardware())
      .child(h_flex().p(10).gap(8).border_t_1().border_color(c.border)
        .child(mono(`${liveWorkers(d).length}/${d.max} worker`, 11)).child(div().flex_1())
        .child(this.switcher("rio")))
      .when(this.toast?.at === "explorer", (el) => el.child(this.toastView((v) => v.top(80))));
  }

  refreshHint(cx) {
    if (this.syncing) return;
    this.syncing = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let ok = false;
      try {
        const r = await exec("python3", [`${home()}/rio/scripts/rio.py`, "sync"], { timeout: 60000 });
        ok = r.code === 0 && JSON.parse(r.stdout).errors === 0;
      } catch { /* dikabari lewat toast */ }
      if (ok) syncedAt = Date.now();
      this.syncing = false;
      this.showToast(ok, ok ? "GitHub updated" : "Failed to fetch GitHub", "explorer");
      cx.notify();
    });
  }

  // ---------- panel kanan ----------
  side() {
    const c = C(), d = this.data();
    const tab = spaces().flatMap((s) => s.tabs.map((t) => ({ ...t, shown: s.active && t.active }))).find((t) => t.shown);
    const w = d.workers.find((w) => w.name === tab?.name);
    return w ? this.workerPanel(w, d) : this.board(d);
  }

  stat(label, value, color, lines, onClick) {
    const c = C();
    return div().flex_1().min_w(0).child(box(color, v_flex().id(`stat-${label}`).p(8).gap(2).bg(c.raised).h(142).cursor_pointer().on_click(onClick)
      .child(mono(label, 10)).child(text(value, 20, color).font_semibold().font_family(MONO))
      .children(lines.map((l) => mono(l, 9).flex_none()))));
  }

  card(w) {
    const c = C(), [label, color] = stateOf(w);
    const hot = w.status === "needs_decision";
    return box(hot ? c.lime : color, v_flex().id(`card-${w.name}`).p(10).gap(5).bg(c.raised).cursor_pointer()
      .on_click(() => dialog("session", { id: w.name }))
      .child(h_flex().gap(6).child(div().flex_1().min_w(0).child(mono(w.name, 12, c.foreground).truncate())).child(tag(label, color, label === "done")))
      .child(text(w.title, 12).truncate())
      .when(hot, (el) => el.child(div().px(6).py(3).bg(c.lime).text_color(c.accent_foreground).font_family(MONO).text_size(10).child(`? ${w.decision}`)))
      .child(h_flex().gap(6).child(tag(w.project, c.cyan)).child(div().flex_1()).child(mono(w.next, 10).truncate())));
  }

  // Jumlah per bagian: badge berwarna, redup kalau kosong.
  count(n, color) {
    const c = C();
    return h_flex().h(24).px(10).items_center().justify_center().rounded(12).flex_none().bg(n ? color : c.raised)
      .text_color(n ? c.accent_foreground : c.muted).font_family(MONO).text_size(14).font_semibold().child(String(n));
  }

  board(d) {
    const c = C(), waiting = decisions(d), live = liveWorkers(d);
    const prs = d.github.pr, review = prs.filter((p) => p.review).length;
    const day = d.usage.days[today()] ?? 0;
    // Worker dan item inbox digabung, supaya jumlahnya cocok dengan "N item perlu dijawab".
    const inLane = (name) => d.workers.filter((w) => lane(w) === name).map((w) => this.card(w));
    const itemCard = (i) => this.row(`bd-${i.id}`, i.title, `${i.id} · ${i.project}`, [tag(en(i.type), c.muted), tag(en(i.stage), c.cyan)], false, () => dialog("inbox", { id: i.id }));
    const doing = openItems(d).filter((i) => i.stage === "dikerjakan" && !waiting.includes(i) && !d.workers.some((w) => w.item === i.id));
    const groups = [["NEEDS ANSWER", [...inLane("needs_decision"), ...waiting.map(itemCard)]],
      ["IN PROGRESS", [...inLane("working"), ...doing.map(itemCard)]], ["DONE", inLane("done")]];
    return v_flex().size_full().bg(c.background)
      .child(v_flex().px(12).py(8).border_b_2().border_color(c.border).child(mono("BOARD", 13, c.foreground)).child(mono("ALL WORKERS", 10)))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(10)
        .child(box(waiting.length ? c.orange : c.lime, v_flex().p(14).gap(10).bg(c.background)
          .child(text(d.name ? `${PERIODS[period()]}, ${d.name}` : PERIODS[period()], 22).font_semibold())
          .child(box(c.violet, h_flex().px(10).py(10).gap(8).items_center().bg(c.raised)
            .child(h_flex().w(20).h(20).flex_none().items_center().justify_center().text_size(18).text_color(c.lime).child(TWINKLE[(this.twinkle ?? 0) % TWINKLE.length]))
            .child(v_flex().flex_1().min_w(0).child(mono(`${period().toUpperCase()} JOKE`, 9, c.muted)).child(text(jokeText(), 13, "#ffffff").font_semibold())
              .child(h_flex().pt(4).child(div().id("joke-credit").cursor_pointer().on_click(() => open("https://v2.jokeapi.dev"))
                .child(mono("via JokeAPI by Sv443 ↗", 9, c.muted)))))))
          .child(mono(waiting.length ? `${waiting.length} item(s) need an answer` : "nothing is waiting on you", 12, waiting.length ? c.orange : c.green))
          .child(h_flex().child(button("b-inbox", `INBOX ${waiting.length} ▸`, () => dialog("inbox"), { color: c.lime, filled: true })))
          .child(h_flex().gap(8)
            .child(this.stat("WORKER", `${live.length}/${d.max}`, c.lime, [`${openItems(d).length} open items`], () => dialog("kanban")))
            .child(this.stat("TOKEN", tokens(day), c.pink, Object.entries(d.usage.projects).filter(([, v]) => v[today()]).map(([p, v]) => `${p} ${tokens(v[today()])}`), () => dialog("stats")))
            .child(this.stat("PR REVIEW", review, c.cyan, [`${prs.filter((p) => p.mine).length} my PRs`, "view PRs ▸"], () => dialog("pr")))
            .child(this.stat("ISSUE", d.github.issue.length, c.orange, [`${d.github.issue.filter((i) => i.assigned).length} assigned`], () => dialog("issue"))))
          .child(this.summary(d))))
        .children(groups.flatMap(([title, list], i) => [section(`0${i + 1}`, title, this.count(list.length, [c.orange, c.violet, c.green][i]))]
          .concat(list.length ? list : [mono("none yet", 11, c.dim)]))));
  }

  // Ringkasan 7 hari, di bawah kartu angka pada board.
  summary(d) {
    const c = C(), days = lastDays(), mode = this.card7 ?? "tokens", a = shared("rio.activity");
    const sum = (v) => days.reduce((n, k) => n + (v[k] ?? 0), 0);
    const figure = (label, value, color) => v_flex().flex_1().min_w(0).child(mono(label, 9)).child(text(String(value), 16, color).font_semibold().font_family(MONO));
    const tab = (id) => button(`sum-${id}`, id.toUpperCase(), (_e, cx) => { this.set("card7", id, cx); if (id === "activity") cx.spawn((cx) => this.fetchActivity(cx)); },
      mode === id ? { color: c.lime, filled: true } : {});
    const bars = (items, max) => h_flex().h(92).gap(6).items_end().children(items.map(([day, value, label]) => v_flex().flex_1().min_w(0).h_full().gap(2).items_center().justify_end()
      .child(mono(label, 9, c.foreground))
      .child(div().w_full().h(Math.max(2, Math.round(56 * value / max))).bg(day === today() ? c.lime : c.pink))
      .child(mono(shortDay(day), 9))));
    let body;
    if (mode === "tokens") {
      body = [h_flex().gap(8)
        .child(figure("TOKEN", tokens(sum(d.usage.days)), c.lime))
        .child(figure("WORKERS CREATED", d.workers.length, c.cyan))
        .child(figure("ITEMS DONE", d.inbox.filter((i) => i.stage === "selesai").length, c.green)),
      bars(days.map((k) => [k, d.usage.days[k] ?? 0, tokens(d.usage.days[k] ?? 0)]), Math.max(1, ...days.map((k) => d.usage.days[k] ?? 0))),
      h_flex().flex_wrap().gap(10).children(Object.entries(d.usage.projects).filter(([, v]) => sum(v)).map(([p, v]) => mono(`${p} ${tokens(sum(v))}`, 10)))];
    } else if (!a) {
      body = [mono(this.activityError ?? "loading…", 11, this.activityError ? c.orange : c.lime)];
    } else {
      const total = a.days.reduce((n, x) => n + x.seconds, 0);
      body = [h_flex().gap(8)
        .child(figure("TIME", duration(total), c.lime))
        .child(figure("TODAY", duration(a.days[6].seconds), c.cyan))
        .child(figure("AI LINES", tokens(a.lines), c.green)),
      bars(a.days.map((x) => [x.day, x.seconds, x.seconds ? duration(x.seconds) : "–"]), Math.max(1, ...a.days.map((x) => x.seconds))),
      h_flex().flex_wrap().gap(10).children(a.projects.map((p) => [p, a.days.reduce((n, x) => n + (x.projects[p] ?? 0), 0)]).filter(([, v]) => v).map(([p, v]) => mono(`${p} ${duration(v)}`, 10)))];
    }
    return box(c.pink, v_flex().p(10).gap(8).bg(c.raised)
      .child(h_flex().gap(6).items_center().child(div().flex_1().min_w(0).child(mono("7-DAY SUMMARY", 11, c.foreground))).child(tab("tokens")).child(tab("activity")))
      .children(body)
      .child(h_flex().child(button("sum-open", "OPEN SUMMARY ▸", () => dialog("stats", { mode }), { color: c.pink, filled: true }))));
  }

  details(w) {
    const c = C();
    const line = (k, v) => h_flex().gap(10).items_start().child(div().w(84).flex_none().child(mono(k)))
      .child(div().flex_1().min_w(0).child(mono(v || "-", 11, c.foreground)));
    return v_flex().gap(4).child(line("PROJECT", w.project)).child(line("TERMINAL", `${w.terminal} · ${w.agent}`))
      .child(line("PHASE", w.phase)).child(line("SESSION", w.conversation.session)).child(line("FOLDER", w.folder)).child(line("UPDATE", w.updated && stamp(w.updated)));
  }

  history(w) {
    const c = C();
    return v_flex().gap(4).children([...w.history].reverse().map((h) => h_flex().gap(8).items_start()
      .child(div().w(84).flex_none().child(mono(`${shortDay(h.at.slice(0, 10))} ${h.at.slice(11, 16)}`, 10)))
      .child(div().w(56).flex_none().child(mono(h.kind, 10, c.violet)))
      .child(div().flex_1().min_w(0).child(mono(h.text, 10, c.foreground)))));
  }

  talk(w) {
    const c = C();
    return v_flex().gap(6).children(w.conversation.messages.length
      ? w.conversation.messages.map((m) => v_flex().p(8).gap(3).border_l_2().border_color(c.cyan).bg(c.raised)
        .child(mono(`WORKER · ${m.at} UTC`, 10, c.cyan)).child(text(m.text, 12)))
      : [mono(w.live ? "no conversation yet" : "worker is no longer running", 11, c.dim)]);
  }

  quick(w) {
    const c = C(), head = `[Kanban ${w.name}]`;
    const context = `item: ${w.title} | status ${w.status}, fase ${w.phase} | terminal ${w.terminal}${w.decision ? ` | ditanya: ${w.decision}` : ""}`;
    const act = (id, label, msg, color) => button(`q-${id}-${w.name}`, label, (_e, cx) => this.send(`${head} ${msg}\n${context}`, cx), { color });
    return h_flex().gap(6).flex_wrap().children([
      ...w.choices.map((o, i) => act(`c${i}`, o, `pilihan saya: ${o}`, c.lime)),
      act("go", "Continue", "lanjutkan"), act("sum", "Summarize status", "ringkas statusnya"),
      act("done", "✓ Close (done)", "tutup, anggap selesai", c.green), act("drop", "× Drop", "drop tugas ini (tanya dulu sebelum menghapus apa pun)", c.orange)]);
  }

  workerPanel(w, d) {
    const c = C();
    this.target = `Worker ${w.name}`;
    const tabButton = (id, label) => button(`side-${id}`, label, (_e, cx) => this.set("sideTab", id, cx), this.sideTab === id ? { color: c.lime, filled: true } : {});
    const body = this.sideTab === "ringkas"
      ? [box(stateOf(w)[1], v_flex().p(12).gap(8).bg(c.background).child(text(w.name.slice(2).toUpperCase(), 18).font_semibold()).child(text(w.title, 12, c.muted))
          .child(h_flex().gap(4).child(tag(...stateOf(w))).child(tag(w.phase, c.violet)).child(tag(w.project, c.cyan)))
          .child(mono(`→ ${w.next}`, 11)).when(Boolean(w.decision), (el) => el.child(div().p(8).bg(c.lime).text_color(c.accent_foreground).text_size(12).child(w.decision)))),
        this.quick(w), section("01", "LAST REPORT"), text(w.report || "no report yet", 12, w.report ? c.foreground : c.dim),
        section("02", "CONVERSATION"), this.talk(w)]
      : this.sideTab === "detail" ? [section("03", "DETAIL"), this.details(w), section("04", "WORKER BRIEF"), text(w.brief, 11, c.muted)]
      : [section("05", `HISTORY (${w.history.length})`), this.history(w)];
    return v_flex().size_full().bg(c.background)
      .child(h_flex().px(12).py(8).gap(6).items_center().border_b_2().border_color(c.border)
        .child(v_flex().flex_1().min_w(0).child(mono("WORKER", 13, c.foreground)).child(mono(w.name, 10).truncate()))
        .child(tabButton("ringkas", "SUMMARY")).child(tabButton("detail", "DETAIL")).child(tabButton("riwayat", "HISTORY"))
        .child(button("to-board", "BOARD ▸", () => { if (d.rio) run("agent.focus", { terminal: d.rio }); })))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(10).children(body))
      .child(this.composer(w.name));
  }

  // ---------- dialog ----------
  frame(title, subtitle, color, counters, body, actions = []) {
    const c = C();
    return v_flex().size_full().min_h(0).bg(c.background).border_2().border_color(color)
      .child(h_flex().p(14).gap(12).items_center().border_b_2().border_color(c.border)
        .child(mono(title, 20, c.foreground).font_semibold())
        .child(v_flex().flex_1().min_w(0).child(mono(subtitle, 13, color)).child(mono("Esc to close", 10, c.dim)))
        .children(counters.map(([k, v, col, onClick, active]) => {
          const tile = v_flex().id(`counter-${k}`).px(10).py(4).bg(active ? c.hover : c.raised)
            .child(mono(active ? `● ${k}` : k, 9, active ? c.foreground : c.muted)).child(text(v, 16, col).font_semibold());
          return box(col, onClick ? tile.cursor_pointer().hover((s) => s.bg(c.hover)).on_click(onClick) : tile, 3);
        }))
        .children(actions)
        .child(button("esc", "ESC ×", () => closeOverlay(props().overlay))))
      .child(div().flex_1().min_h(0).child(body));
  }

  split(left, right) {
    const c = C();
    return h_flex().size_full().min_h(0).items_start()
      .child(v_flex().w(380).h_full().flex_none().border_r_2().border_color(c.border).child(left))
      .child(v_flex().flex_1().h_full().min_w(0).child(right));
  }

  chips(list) {
    const c = C();
    return h_flex().p(10).gap(6).flex_wrap().border_b_1().border_color(c.border).children(list.map(([id, label, n]) =>
      button(`chip-${id}`, `${label} ${n}`, (_e, cx) => this.set("filter", id, cx), this.filter === id ? { color: c.lime, filled: true } : {})));
  }

  row(id, title, meta, tags, active, onClick) {
    const c = C();
    return box(active ? c.lime : c.border, v_flex().id(id).p(10).gap(4).bg(c.raised).cursor_pointer().on_click(onClick)
      .child(text(title, 13).font_semibold()).child(mono(meta, 10)).child(h_flex().gap(4).flex_wrap().children(tags)));
  }

  inbox(d) {
    const c = C();
    const newest = (items) => [...items].reverse(); // data tersimpan urut dibuat
    const scopes = { buka: newest(openItems(d)), hari: newest(d.inbox.filter((i) => i.created.startsWith(today()))), riwayat: newest(d.inbox) };
    // Item selesai yang dibuka dari Kanban hanya ada di riwayat.
    const scope = this.scope ?? (this.sel && d.inbox.some((i) => i.id === this.sel && i.stage === "selesai") ? "riwayat" : "buka");
    const all = scopes[scope];
    const show = (next) => (_e, cx) => { this.scope = next; this.filter = "semua"; this.sel = null; cx.notify(); };
    const types = [...new Set(all.map((i) => i.type))];
    const list = all.filter((i) => this.filter === "semua" || i.type === this.filter);
    const item = list.find((i) => i.id === this.sel) ?? list[0];
    this.target = item ? `Inbox ${item.id}` : "Inbox baru";
    const left = v_flex().size_full().min_h(0)
      .child(this.chips([["semua", "ALL", all.length], ...types.map((t) => [t, en(t).toUpperCase(), all.filter((i) => i.type === t).length])]))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().p(10).gap(8).children(list.map((i) => this.row(`in-${i.id}`, i.title, `${i.from} · ${i.id} · ${stamp(i.created)}`,
        [tag(en(i.type), c.lime), tag(i.project, c.cyan), tag(en(i.stage), c.muted)], i.id === item?.id, (_e, cx) => this.set("sel", i.id, cx)))));
    const reply = (msg) => (_e, cx) => this.send(`[Inbox ${item.id}] ${msg}\nItem: ${item.title} (${item.project})`, cx);
    const closed = item?.stage === "selesai";
    const options = item && !closed ? (item.choices.length ? item.choices : item.stage === "ide" ? ["gas", "detailkan dulu"] : ["setuju", "tolak", "jelaskan"]) : [];
    const empty = { buka: "Inbox is empty.", hari: "No items today yet.", riwayat: "No history yet." }[scope];
    const detail = !item
      ? v_flex().p(16).gap(8).child(text(empty, 16)).child(text("Write an idea or task below. Rio records and details it first.", 12, c.muted))
      : v_flex().p(16).gap(10)
        .child(h_flex().gap(6).child(tag(en(item.type), c.lime, true)).child(tag(item.project, c.cyan)).child(mono(`${item.id} · created ${stamp(item.created)}`, 10)))
        .child(text(item.title, 19).font_semibold())
        .when(Boolean(item.ask), (el) => el.child(box(c.lime, v_flex().p(10).gap(2).bg(c.lime).child(mono("THE ASK", 10, c.accent_foreground)).child(text(item.ask, 13, c.accent_foreground)), 3)))
        .child(section("01", "SOURCE")).child(mono(`from ${item.from}`, 12, c.foreground))
        .child(section("02", `LINK (${item.links.length})`))
        .children(item.links.map((l, n) => button(`link-${n}`, `${l} ↗`, () => open(l))))
        .child(section("03", "CONTEXT FROM RIO")).child(TextView.markdown(`ctx-${item.id}`, item.context || "none yet"))
        .when(!closed, (el) => el.child(section("04", "OPTIONS · CLICK TO SEND TO RIO")))
        .children(options.map((o, n) => button(`opt-${n}`, `■ ${item.choices.length ? o : OPTION[o] ?? o}`, reply(item.choices.length ? `pilih: ${o}` : o), { color: c.lime })))
        .child(section("05", "HISTORY")).children(item.history.map((h) => mono(`${stamp(h.at)}  ${h.text}`, 10)))
        .when(!closed, (el) => el.child(h_flex().pt(8).child(button("in-done", "✓ DONE", reply("tandai selesai"), { color: c.green }))));
    const right = v_flex().size_full().min_h(0).child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().child(detail))
      .child(this.composer(item?.id ?? "new item"));
    const n = decisions(d).length;
    return this.frame("INBOX", n ? "Something needs your decision" : "All clear, nothing queued", n ? c.orange : c.lime,
      [["OPEN", scopes.buka.length, c.lime, show("buka"), scope === "buka"],
        ["TODAY", scopes.hari.length, c.muted, show("hari"), scope === "hari"],
        ["HISTORY", scopes.riwayat.length, c.cyan, show("riwayat"), scope === "riwayat"]], this.split(left, right));
  }

  github(d, kind) {
    const c = C(), all = d.github[kind], label = kind === "pr" ? "PR" : "ISSUE";
    const tests = { semua: () => true, review: (x) => x.review, assigned: (x) => x.assigned, mine: (x) => x.mine, stale: (x) => x.stale };
    const count = (k) => all.filter(tests[k]).length;
    const past = d.github.history ?? [], history = kind === "pr" && this.filter === "riwayat";
    this.repo ??= "semua";
    const list = history ? past.filter((x) => this.repo === "semua" || x.project === this.repo) : all.filter(tests[this.filter] ?? tests.semua);
    const key = (x) => `${x.project}#${x.number}`;
    const x = list.find((x) => key(x) === this.sel) ?? list[0];
    this.target = x ? `${label} ${key(x)}` : label;
    const chips = [["semua", "ALL", all.length], ...(kind === "pr" ? [["review", "NEEDS REVIEW", count("review")]] : []),
      ["assigned", "ASSIGNED", count("assigned")], ["mine", "MINE", count("mine")], ["stale", "STALE 30+", count("stale")],
      ...(kind === "pr" ? [["riwayat", "HISTORY", past.length]] : [])];
    const stateColor = { merged: c.violet, closed: c.orange, open: c.lime };
    const repos = [["semua", "ALL REPOS"], ...(d.projects ?? []).map((p) => [p, p])];
    const left = v_flex().size_full().min_h(0).child(this.chips(chips))
      .when(history, (el) => el.child(h_flex().px(10).py(8).gap(6).flex_wrap().border_b_1().border_color(c.border).children(repos.map(([id, name]) =>
        button(`repo-${id}`, `${name} ${past.filter((x) => id === "semua" || x.project === id).length}`, (_e, cx) => this.set("repo", id, cx),
          this.repo === id ? { color: c.cyan, filled: true } : {})))))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().p(10).gap(8)
        .children(list.length ? list.map((y) => this.row(`gh-${key(y)}`, y.title, `${key(y)} · created ${stamp(y.created)} · updated ${stamp(y.updated)}`,
          history ? [tag(y.state, stateColor[y.state] ?? c.muted, true)]
            : [...(y.mine ? [tag("mine", c.violet, true)] : []), ...(y.stale ? [tag("stale 30+", c.dim)] : []), ...y.labels.map((l) => tag(l, c.cyan))],
          y === x, (_e, cx) => this.set("sel", key(y), cx))) : [mono(history ? "no PR history yet" : `no open ${label}`, 12, c.dim)]));
    const detail = !x ? v_flex().p(16).children(d.github.errors?.length ? d.github.errors.map((e) => mono(e, 11, c.orange)) : [text(history ? "No PR history yet." : `No open ${label} in ${(d.projects ?? []).join(" / ")}.`, 13, c.muted)])
      : v_flex().p(16).gap(10)
        .child(mono(key(x), 12, c.cyan)).child(text(x.title, 19).font_semibold())
        .child(mono(history ? `by ${x.author} · ${x.state} · created ${stamp(x.created)}` : `by ${x.author} · ${x.comments} comments`, 11))
        .child(section("01", "LINK")).child(button("gh-open", "OPEN ON GITHUB ↗", () => open(x.url), { color: c.lime }))
        .child(section("02", "DESCRIPTION")).child(TextView.markdown(`body-${key(x)}`, x.body || "_empty_").raw_html(false))
        .when(!history, (el) => el.child(section("03", "ACTIONS"))
        .child(h_flex().gap(6).child(button("gh-work", kind === "pr" ? "Ask Rio to review" : "Ask Rio to work on it",
          (_e, cx) => this.send(`[${label} ${key(x)}] ${kind === "pr" ? "review PR ini" : "kerjakan issue ini"}: ${x.title} ${x.url}`, cx), { color: c.lime, filled: true }))));
    const right = v_flex().size_full().min_h(0).child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().child(detail))
      .child(this.composer(x ? key(x) : ""));
    return this.frame(label, `${all.length} open · ${count("mine")} mine`, c.violet,
      [["ASSIGNED", count("assigned"), c.lime], ["STALE 30+", count("stale"), c.orange]], this.split(left, right));
  }

  kanban(d) {
    const c = C();
    // Satu papan per project. Item di luar daftar project masuk tab LAINNYA.
    const known = d.projects ?? [];
    const group = (x) => known.includes(x.project) ? x.project : "lainnya";
    const open = openItems(d).filter((i) => !d.workers.some((w) => w.item === i.id && w.status !== "dropped"));
    const workers = d.workers.filter((w) => w.status !== "dropped");
    const names = [...known, ...([...open, ...workers].some((x) => group(x) === "lainnya") ? ["lainnya"] : [])];
    const active = (name) => [...workers.filter((w) => group(w) === name && lane(w) !== "done"), ...open.filter((i) => group(i) === name)].length;
    if (!names.includes(this.project)) this.project = names.find((n) => active(n)) ?? names[0];
    const here = (x) => group(x) === this.project;
    const free = open.filter(here), mine = workers.filter(here);
    const itemCard = (i) => this.row(`kb-${i.id}`, i.title, `${i.id} · ${i.project}`, [tag(en(i.type), c.muted), tag(en(i.stage), c.cyan)], false, () => dialog("inbox", { id: i.id }));
    const cols = [
      ["01 QUEUE", c.cyan, free.filter((i) => ["ide", "siap"].includes(i.stage)).map(itemCard)],
      ["02 IN PROGRESS", c.violet, [...mine.filter((w) => lane(w) === "working").map((w) => this.card(w)), ...free.filter((i) => i.stage === "dikerjakan").map(itemCard)]],
      ["03 NEEDS ANSWER", c.lime, [...mine.filter((w) => lane(w) === "needs_decision").map((w) => this.card(w)), ...free.filter((i) => i.stage === "perlu dijawab").map(itemCard)]],
      ["04 DONE", c.green, [...mine.filter((w) => lane(w) === "done").map((w) => this.card(w)), ...d.inbox.filter((i) => here(i) && i.stage === "selesai" && !d.workers.some((w) => w.item === i.id)).map(itemCard)]]];
    const running = (name) => liveWorkers(d).filter((w) => group(w) === name).length;
    const tabs = names.map((n) => [en(n).toUpperCase(), running(n), c.lime, (_e, cx) => this.set("project", n, cx), n === this.project]);
    const asking = decisions(d).filter(here).length;
    return this.frame("KANBAN", asking ? `${asking} item(s) need an answer` : "nothing is waiting on you", asking ? c.orange : c.lime,
      [...tabs, ["WORKER", `${liveWorkers(d).length}/${d.max}`, c.muted]],
      h_flex().size_full().min_h(0).p(12).gap(10).items_start().children(cols.map(([title, color, cards], n) =>
        v_flex().flex_1().min_w(0).h_full().border_2().border_color(c.border)
          .child(h_flex().p(8).bg(c.raised).border_t_4().border_color(color).child(div().flex_1().child(mono(title, 12, c.foreground))).child(tag(cards.length, color)))
          .child(v_flex().id(`col-${n}`).flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(8)
            .children(cards.length ? cards : [mono("none yet", 11, c.dim)])))));
  }

  // ---------- plan ----------
  // Rencana yang ditulis user sendiri; disimpan lewat rio.py supaya Rio juga bisa membacanya.
  planRun(args, cx, after) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", [`${home()}/rio/scripts/rio.py`, "plan", ...args], { timeout: 30000 });
        if (r.code !== 0) throw new Error(r.stderr || r.stdout);
        const s = await exec("python3", [`${home()}/rio/scripts/rio.py`, "show"], { timeout: 30000 });
        setShared("rio.data", { ...this.data(), plans: JSON.parse(s.stdout).plans ?? [] });
        after?.();
      } catch (e) {
        notify({ title: "Could not save the plan", body: String(e.message ?? e).slice(-200), level: "error" });
      }
      cx.notify();
    });
  }

  savePlan(cx) {
    const title = this.planInput.value().trim();
    if (!title) return;
    const editing = this.editing, project = (editing ? this.editProject : this.planProject) ?? "";
    // Judul ditempel dengan "=" supaya teks yang diawali "-" tidak terbaca sebagai opsi.
    this.planRun(editing ? ["set", editing, `--title=${title}`, `--project=${project}`] : ["add", `--title=${title}`, `--project=${project}`], cx, () => {
      this.editing = null;
      this.planInput.set_value("");
    });
  }

  plan(d) {
    const c = C(), plans = d.plans ?? [], filter = this.planProject ?? "";
    // Chip project menyaring papan; plan baru ikut project yang sedang dipilih.
    const all = filter ? plans.filter((p) => p.project === filter) : plans;
    // Plan lama cuma punya "done"; kolomnya diturunkan dari situ.
    const statusOf = (p) => p.status || (p.done ? "done" : "todo");
    const cols = [["todo", "01 PLAN", c.cyan], ["doing", "02 IN PROGRESS", c.violet], ["done", "03 DONE", c.green]];
    const pick = (id, label, n) => button(`plan-filter-${id || "all"}`, `${label} ${n}`, (_e, cx) => { this.planProject = id; cx.notify(); },
      filter === id ? { color: c.lime, filled: true } : {});
    // Saat mengedit, project plan diganti di sini (klik lagi untuk melepas) tanpa mengubah filter.
    const assign = (id) => button(`plan-assign-${id}`, id, (_e, cx) => { this.editProject = this.editProject === id ? "" : id; cx.notify(); },
      this.editProject === id ? { color: c.cyan, filled: true } : {});
    const stop = (cx) => { this.editing = null; this.planInput.set_value(""); cx.notify(); };
    const form = v_flex().p(12).gap(8).border_b_2().border_color(c.border)
      .child(mono(this.editing ? `EDITING ${this.editing}` : filter ? `NEW PLAN · ${filter}` : "NEW PLAN", 11, c.lime))
      .child(h_flex().gap(8).items_center()
        .child(Input.new(this.planInput).flex_1().min_w(0).h(36).px(10).border_2().border_color(c.input).bg(c.background).text_size(13).text_color(c.foreground))
        .child(button("plan-save", this.editing ? "SAVE" : "+ ADD", (_e, cx) => this.savePlan(cx), { color: c.lime }))
        .when(Boolean(this.editing), (el) => el.child(button("plan-cancel", "CANCEL", (_e, cx) => stop(cx)))))
      .when(Boolean(this.editing), (el) => el.child(h_flex().gap(6).items_center().flex_wrap().child(mono("PROJECT", 10))
        .children((d.projects ?? []).map(assign))));
    const filters = h_flex().px(12).py(10).gap(6).items_center().flex_wrap().border_b_1().border_color(c.border)
      .child(mono("FILTER", 10)).child(pick("", "ALL", plans.length))
      .children((d.projects ?? []).map((p) => pick(p, p, plans.filter((x) => x.project === p).length)));
    const move = (p, to) => (_e, cx) => { this.removing = null; this.planRun(["set", p.id, "--status", to], cx); };
    const card = (p, n) => {
      const color = cols[n][2];
      return box(this.editing === p.id ? c.lime : c.border, v_flex().id(`plan-${p.id}`).p(10).gap(8).bg(c.raised)
        .child(text(p.title, 13, n === 2 ? c.muted : c.foreground).font_semibold())
        .child(h_flex().gap(6).items_center().flex_wrap().child(mono(`${p.id} · ${stamp(p.created)}`, 10))
          .when(Boolean(p.project), (el) => el.child(tag(p.project, color))))
        .child(h_flex().gap(6).flex_wrap()
          .when(n > 0, (el) => el.child(button(`plan-back-${p.id}`, "◂", move(p, cols[n - 1]?.[0]))))
          .when(n < 2, (el) => el.child(button(`plan-next-${p.id}`, n === 0 ? "START ▸" : "DONE ▸", move(p, cols[n + 1]?.[0]), { color: cols[n + 1]?.[2] })))
          .when(n < 2, (el) => el.child(button(`plan-go-${p.id}`, "SEND TO RIO", (_e, cx) =>
            this.send(`[Plan ${p.id}] ${p.title}${p.project ? `\nProject: ${p.project}` : ""}`, cx))))
          .child(button(`plan-edit-${p.id}`, "EDIT", (_e, cx) => {
            this.editing = p.id; this.editProject = p.project; this.removing = null; this.planInput.set_value(p.title); cx.notify();
          }))
          // Hapus perlu dua klik supaya tidak kehapus karena salah pencet.
          .child(button(`plan-rm-${p.id}`, this.removing === p.id ? "SURE?" : "×", (_e, cx) => {
            if (this.removing !== p.id) { this.removing = p.id; cx.notify(); return; }
            this.removing = null;
            this.planRun(["rm", p.id], cx, () => { if (this.editing === p.id) { this.editing = null; this.planInput.set_value(""); } });
          }, { color: c.orange, filled: this.removing === p.id }))));
    };
    const inCol = (id) => all.filter((p) => statusOf(p) === id).reverse();
    const open = all.length - inCol("done").length;
    return this.frame("PLAN", open ? `${open} open plan(s)` : "nothing planned yet", c.lime,
      cols.map(([id, title, color]) => [title.slice(3), inCol(id).length, color]),
      v_flex().size_full().min_h(0).child(form).child(filters)
        .child(h_flex().flex_1().min_h(0).p(12).gap(10).items_start().children(cols.map(([id, title, color], n) => {
          const cards = inCol(id);
          return v_flex().flex_1().min_w(0).h_full().border_2().border_color(c.border)
            .child(h_flex().p(8).bg(c.raised).border_t_4().border_color(color).child(div().flex_1().child(mono(title, 12, c.foreground))).child(tag(cards.length, color)))
            .child(v_flex().id(`plan-col-${id}`).flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(8)
              .children(cards.length ? cards.map((p) => card(p, n)) : [mono("none yet", 11, c.dim)]));
        }))));
  }

  async fetchActivity(cx) {
    try {
      const r = await exec("python3", [`${home()}/rio/scripts/activity.py`], { timeout: 60000 });
      if (r.code !== 0) throw new Error(r.stderr);
      setShared("rio.activity", JSON.parse(r.stdout));
      this.activityError = null;
    } catch (e) { this.activityError = String(e.message ?? e).slice(-200); }
    cx.notify();
  }

  // Versi "WakaTime": waktu aktif, hasil AI, dan grafik per project.
  activity() {
    const c = C(), a = shared("rio.activity");
    if (!a) return v_flex().p(12).child(mono(this.activityError ?? "loading…", 12, this.activityError ? c.orange : c.lime));
    const card = (label, value, note, color) => v_flex().flex_1().min_w(0).px(10).py(6).bg(c.raised).border_2().border_color(c.border)
      .child(mono(label, 9)).child(text(value, 16, color ?? c.foreground).font_semibold()).child(mono(note, 9, c.dim));
    const total = a.days.reduce((n, x) => n + x.seconds, 0);
    const top = [...a.days].sort((x, y) => y.seconds - x.seconds)[0];
    const max = Math.max(1, top.seconds), date = new Date(`${top.day}T12:00:00`);
    const colors = [c.lime, c.cyan, c.violet, c.orange, c.pink, c.green];
    const colorOf = (name) => colors[a.projects.indexOf(name) % colors.length];
    const share = (name) => a.days.reduce((n, x) => n + (x.projects[name] ?? 0), 0);
    const calls = Math.max(1, Object.values(a.kinds).reduce((x, y) => x + y, 0));
    const panel = (title, body) => v_flex().flex_1().min_w(0).p(8).gap(6).border_2().border_color(c.border).child(mono(title, 11, c.foreground)).child(body);
    return v_flex().id("activity-body").size_full().min_h(0).overflow_y_scrollbar().p(12).gap(8)
      .child(h_flex().gap(8).items_center()
        .child(v_flex().w(240).flex_none().child(text(duration(total), 28).font_semibold()).child(mono("over the last 7 days", 11)))
        .child(card("CURRENT DAY", duration(a.days[6].seconds), "today", c.lime))
        .child(card("DAILY AVERAGE", duration(total / 7), "over 7 days", c.cyan))
        .child(card("MOST ACTIVE", total ? `${DAYS_EN[date.getDay()].slice(0, 3)} ${shortDay(top.day)}` : "–", total ? `top day · ${duration(top.seconds)}` : "no activity", c.pink)))
      .child(h_flex().gap(8)
        .child(card("AI LINES", tokens(a.lines), "written by Edit and Write"))
        .child(card("TOKENS", tokens(a.in + a.out), `${tokens(a.in)} in · ${tokens(a.out)} out`))
        .child(card("COST", `$${a.cost.toFixed(2)}`, a.unpriced ? "partial: unknown model" : "at API prices, not billed"))
        .child(card("YOUR PROMPTS", String(a.prompts), "messages you sent"))
        .child(card("SESSIONS", String(a.sessions), "Claude Code sessions")))
      .child(h_flex().gap(8).items_start()
        .child(panel("PROJECTS", v_flex().gap(6)
          .child(h_flex().h(130).gap(8).items_end().children(a.days.map((x) => v_flex().flex_1().min_w(0).h_full().gap(2).items_center().justify_end()
            .child(mono(x.seconds ? duration(x.seconds) : "–", 9, c.foreground))
            .child(v_flex().w_full().children(a.projects.filter((n) => x.projects[n]).map((n) => div().w_full().h(Math.max(1, Math.round(96 * x.projects[n] / max))).bg(colorOf(n)))))
            .child(mono(shortDay(x.day), 9)))))
          .child(h_flex().flex_wrap().gap(12).children(a.projects.filter(share).map((n) => h_flex().gap(4).items_center()
            .child(div().w(8).h(8).bg(colorOf(n))).child(mono(`${n} ${duration(share(n))}`, 10)))))))
        .child(panel("CATEGORIES", v_flex().gap(6).children(Object.entries(a.kinds).sort((x, y) => y[1] - x[1]).map(([name, n], i) => v_flex().gap(3)
          .child(h_flex().child(div().flex_1().child(mono(name, 11, c.foreground))).child(mono(`${Math.round(100 * n / calls)}% · ${n} actions`, 10)))
          .child(div().w_full().h(8).bg(c.raised).child(div().h(8).w(Math.max(2, Math.round(460 * n / calls))).bg(colors[i]))))))))
      .child(mono("From Claude Code logs on this Mac (Rio and your projects). Time counts gaps up to 15 minutes, including while an agent works on its own.", 9, c.dim));
  }

  stats(d) {
    const c = C();
    const days = lastDays();
    const max = Math.max(1, ...days.map((k) => d.usage.days[k] ?? 0));
    const week = days.reduce((a, k) => a + (d.usage.days[k] ?? 0), 0);
    const mode = this.mode;
    const tabs = ["tokens", "activity"].map((id) => button(`mode-${id}`, id.toUpperCase(), (_e, cx) => { this.set("mode", id, cx); if (id === "activity") cx.spawn((cx) => this.fetchActivity(cx)); },
      mode === id ? { color: c.lime, filled: true } : {}));
    if (mode === "activity") return this.frame("SUMMARY", "Coding activity, last 7 days", c.lime, [], this.activity(), tabs);
    return this.frame("SUMMARY", "Claude Code tokens for Rio and all projects", c.pink,
      [["TODAY", tokens(d.usage.days[today()] ?? 0), c.pink], ["7 DAYS", tokens(week), c.lime], ["WORKERS CREATED", d.workers.length, c.cyan], ["ITEMS DONE", d.inbox.filter((i) => i.stage === "selesai").length, c.green]],
      v_flex().size_full().min_h(0).p(12).gap(8)
        .child(section("01", "TOKENS PER DAY (input + output + cache write)"))
        .child(h_flex().h(200).gap(10).items_end().children(days.map((k) => v_flex().flex_1().gap(4).items_center().justify_end().h_full()
          .child(mono(tokens(d.usage.days[k] ?? 0), 11, c.foreground))
          .child(div().w_full().h(Math.max(2, Math.round(150 * (d.usage.days[k] ?? 0) / max))).bg(k === today() ? c.lime : c.pink))
          .child(mono(shortDay(k), 10)))))
        .child(section("02", "PER PROJECT, 7 DAYS"))
        .child(h_flex().flex_wrap().gap(24).children(Object.entries(d.usage.projects).map(([p, v]) => mono(`${p} ${tokens(days.reduce((a, k) => a + (v[k] ?? 0), 0))}`, 12, c.foreground)))), tabs);
  }

  session(d) {
    const c = C(), w = d.workers.find((w) => w.name === this.sel);
    if (!w) return this.frame("SESSION", "worker not found", c.cyan, [], div());
    this.target = `Worker ${w.name}`;
    return this.frame("WORKER SESSION", `${w.name}: ${stateOf(w)[0]}`, c.cyan, [],
      v_flex().size_full().min_h(0)
        .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().p(16).gap(10)
          .child(text(w.title, 17).font_semibold())
          .child(section("01", "DETAIL")).child(this.details(w))
          .child(section("02", "LATEST CONVERSATION")).child(this.talk(w))
          .child(section("03", "HISTORY")).child(this.history(w)))
        .child(div().p(10).child(this.quick(w))).child(this.composer(w.name)),
      w.live ? [button("go-tab", "GO TO WORKER TAB ↗", () => { closeOverlay(props().overlay); run("agent.focus", { terminal: w.terminal }); }, { color: c.violet, filled: true })] : []);
  }

  render() {
    const d = this.data();
    switch (this.view) {
      case "bar": return this.bar();
      case "gitpick": return this.gitPick();
      case "panehead": return this.paneHead();
      case "pomo": return this.pomodoro();
      case "sholat": return this.sholat();
      case "switch": return h_flex().size_full().gap(6).items_center().justify_end().child(this.pomoChip()).child(this.switcher("terminal"));
      case "explorer": return this.explorer();
      case "side": return this.side();
      case "pr": case "issue": return this.github(d, this.view);
      case "kanban": return this.kanban(d);
      case "plan": return this.plan(d);
      case "stats": return this.stats(d);
      case "session": return this.session(d);
      default: return this.inbox(d);
    }
  }
}
