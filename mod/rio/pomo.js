// Logika Pomodoro. Memakai jam selesai (bukan hitung mundur), jadi tetap akurat walau tampilan diganti.
const MIN = 60000;
export const fresh = (p, day) => {
  const s = { focus: 25, rest: 5, phase: "idle", end: 0, left: 0, count: 0, day, ...p };
  return s.day === day ? s : { ...s, day, count: 0 };
};
export const remaining = (s, now) => s.phase === "idle" ? s.focus * MIN : s.left || Math.max(0, s.end - now);
export const clock = (ms) => { const t = Math.ceil(ms / 1000); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
export const start = (s, now) => s.phase === "idle" ? { ...s, phase: "focus", end: now + s.focus * MIN, left: 0 }
  : s.left ? { ...s, end: now + s.left, left: 0 } : s;
export const pause = (s, now) => s.phase === "idle" || s.left ? s : { ...s, left: Math.max(1, s.end - now) };
export const reset = (s) => ({ ...s, phase: "idle", end: 0, left: 0 });
// Fokus habis → istirahat jalan sendiri. Istirahat habis → diam, nunggu diklik.
export const advance = (s, now) => {
  if (s.phase === "idle" || s.left || now < s.end) return [s, null];
  if (s.phase === "rest") return [reset(s), "rest-done"];
  return [{ ...s, phase: "rest", end: now + s.rest * MIN, count: s.count + 1 }, "focus-done"];
};
