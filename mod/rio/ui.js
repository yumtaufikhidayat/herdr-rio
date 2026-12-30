// Potongan tampilan bergaya kotak dengan bayangan geser.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, hc, exec, notify } from "herdr";

export const MONO = "JetBrains Mono";
export const C = () => {
  const t = theme();
  return { ...t, lime: t.accent, pink: t.ansi5, cyan: t.ansi6, violet: t.ansi4, orange: t.blocked, green: t.done };
};

export const text = (s, size, color) => div().text_size(size).text_color(color ?? theme().foreground).child(String(s ?? ""));
export const mono = (s, size, color) => text(s, size ?? 11, color ?? theme().muted).font_family(MONO);

export const tag = (label, color, filled) => div().px(6).border_1().border_color(color)
  .bg(filled ? color : theme().background).text_color(filled ? theme().accent_foreground : color)
  .font_family(MONO).text_size(10).font_semibold().child(String(label).toUpperCase());

export const box = (color, child, shadow = 4) => div().bg(color).pr(shadow).pb(shadow)
  .child(child.border_2().border_color(color === theme().border ? theme().input : color));

export const button = (id, label, onClick, opts = {}) => {
  const c = C(), color = opts.color ?? c.input;
  return h_flex().id(id).h(28).px(10).items_center().flex_none().border_2().border_color(color)
    .bg(opts.filled ? color : c.raised).text_color(opts.filled ? c.accent_foreground : (opts.color ?? c.foreground))
    .font_family(MONO).text_size(11).font_semibold().cursor_pointer().hover((s) => s.opacity(0.8))
    .on_click(onClick).child(label);
};

export const section = (no, title, extra) => h_flex().gap(8).items_center().pt(10).pb(4).border_b_1().border_color(theme().border)
  .child(mono(no, 11, C().pink)).child(mono("/", 11)).child(div().flex_1().font_family(MONO).text_size(12).font_semibold().text_color(theme().foreground).child(title))
  .child(extra ?? div());

export const open = (url) => { if (/^https:\/\//.test(url ?? "")) exec("open", [url]); };

export async function sendRio(data, message) {
  try {
    if (!data?.rio) throw new Error("Rio pane not found; open claude in ~/rio");
    const r = await hc(["send", data.rio, message]);
    if (r.code !== 0) throw new Error(r.stderr || r.stdout);
    notify({ title: "Sent to Rio", body: message.split("\n")[0].slice(0, 90), timeout: 3000 });
    return true;
  } catch (e) {
    notify({ title: "Failed to send to Rio", body: String(e.message ?? e), level: "error" });
    return false;
  }
}
