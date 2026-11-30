// Factory: every piece of software-factory work (docs/factory.md), its lanes, and each lane's
// steps with their state and model. It reads `factory board` (the factory skill's tool), so it
// shows exactly what the lead sees. Click a running step to go to its agent; click a work's
// title to open its PLAN.md beside the focused pane.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, run, exec, appHome, layout } from "herdr";

const HOME = appHome().replace(/\/\.config\/herdr-app\/?$/, "");
const TOOL = `${HOME}/.agents/skills/factory/bin/factory`;
const MARK = { waiting: "·", running: "▶", approved: "✓", changes: "✗", blocked: "!", skipped: "–" };

export default class Factory extends View {
  init(_props, cx) {
    this.data = null;
    this.error = null;
    this.load(cx);
    // Only while the panel is shown: a hidden panel does no work.
    cx.timer.every(15000, (cx) => { if (this.shown()) this.load(cx); });
  }

  shown() {
    const find = (n) => n?.id === "factory-panel" ? n : (n?.children ?? []).map(find).find(Boolean);
    const node = find(layout());
    return node && !node.hidden;
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", [TOOL, "board"], { timeout: 60000 });
        if (r.code !== 0) throw new Error(r.stderr || "factory board failed");
        this.data = JSON.parse(r.stdout);
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e).slice(0, 200);
      }
      cx.notify();
    });
  }

  tone(t, status) {
    return { running: t.working ?? t.ansi3, approved: t.ansi2, changes: t.ansi1, blocked: t.blocked ?? t.ansi1 }[status] ?? t.dim;
  }

  step(t, s, i) {
    const color = this.tone(t, s.status);
    const live = s.status === "running" && s.agent;
    return h_flex().id(`step-${i}-${s.id}`).h(22).px(7).gap(5).items_center().rounded(6).flex_none()
      .border(1).border_color(color + "66").bg(s.status === "running" ? color + "1f" : "#00000000")
      .text_size(11.5).text_color(s.status === "waiting" ? t.muted : t.foreground)
      .tooltip(`${s.role} on ${s.model} · ${s.status}${s.round ? ` · round ${s.round}` : ""}${s.note ? `\n${s.note}` : ""}${s.sha ? `\nat ${s.sha.slice(0, 9)}` : ""}${live ? "\nClick to go to its agent" : ""}`)
      .when(Boolean(live), (el) => el.cursor_pointer().hover((st) => st.bg(color + "33")).on_click(() => run("pane.focus", { terminal: s.agent })))
      .child(div().text_color(color).font_bold().child(MARK[s.status] ?? "·"))
      .child(div().child(s.id))
      .child(div().text_size(10.5).text_color(t.dim).child(s.model === "claude" ? "Claude" : "Codex"));
  }

  lane(t, w, l) {
    const done = l.steps.every((s) => s.status === "approved");
    const stuck = l.steps.some((s) => s.status === "blocked") || /limit|ruling/.test(l.next);
    return v_flex().gap(5).px(10).py(8).rounded(8).border(1).border_color(stuck ? (t.blocked ?? t.ansi1) + "99" : t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(l.title))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`${l.repo}${l.round ? ` · round ${l.round}` : ""}`)))
      .child(h_flex().gap(4).flex_wrap().children(l.steps.map((s, i) => this.step(t, s, `${w.id}-${l.id}-${i}`))))
      .child(div().text_size(11).text_color(done ? t.ansi2 : stuck ? (t.blocked ?? t.ansi1) : t.muted).truncate().child(l.next));
  }

  work(t, w) {
    const open = () => run("pane.split", { direction: "right", argv: ["sh", "-c", `command -v glow >/dev/null && glow -p '${w.plan}' || less '${w.plan}'`] });
    const status = w.status === "planning" ? "waiting for Kyle" : w.status;
    return v_flex().gap(7).pb(14).mb(4).border_b(1).border_color(t.border)
      .child(h_flex().id(`work-${w.id}`).gap(8).items_center().cursor_pointer().on_click(open).tooltip(`${w.path}\nClick to open PLAN.md`)
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(w.title))
        .child(div().flex_none().px(7).py(1).rounded(8).text_size(11)
          .bg(w.status === "planning" ? (t.blocked ?? t.ansi3) + "33" : t.selected).text_color(t.muted).child(status)))
      .child(div().text_size(11).text_color(t.dim).truncate().child(`${w.project} · ${w.last}`))
      .children(w.lanes.map((l) => this.lane(t, w, l)));
  }

  render() {
    const t = theme();
    const works = this.data?.works ?? [];
    return v_flex().id("factory").size_full().min_h(0).rounded(10).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(12.5)
      .child(h_flex().h(44).flex_none().pl(14).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg("mods/factory/factory.svg").size(16).flex_none().text_color(t.foreground))
        .child(div().flex_1().text_size(14).font_semibold().child("Factory"))
        .child(div().text_size(11).text_color(t.dim).child(this.data ? `${works.length} piece${works.length === 1 ? "" : "s"} of work` : ""))
        .child(div().id("factory-close").size(26).flex().items_center().justify_center().rounded(6).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => run("layout.hide", { id: "factory-panel" }))
          .child(svg("mods/pane/close.svg").size(13))))
      .child(v_flex().id("factory-list").flex_1().min_h(0).overflow_y_scrollbar().px(12).py(12).gap(10)
        .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.ansi1).child(`Couldn't read the factory: ${this.error}`)))
        .when(!this.error && this.data && works.length === 0, (el) => el.child(v_flex().gap(6).text_color(t.muted)
          .child(div().child("No factory work yet."))
          .child(div().text_size(11.5).text_color(t.dim).child("Ask a Claude session to dispatch a piece of work (the factory skill); it shows here once planned."))))
        .when(!this.data && !this.error, (el) => el.child(div().text_color(t.dim).child("Reading…")))
        .children(works.map((w) => this.work(t, w))));
  }
}
