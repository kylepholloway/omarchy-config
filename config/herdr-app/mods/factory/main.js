// Factory: three tabs. Inbox: what waits on Kyle (questions, blocked lanes, rulings, plans to
// approve, any agent that needs him). Agents: every running agent as a card, with its factory
// role, lane and model when it is one. Work: every piece of software-factory work
// (docs/factory.md), its lanes, and each lane's steps with their state and model.
// Plans, results and briefs open rendered, as a tab (openDoc). It reads `factory board` (the factory skill's tool), so it
// shows exactly what the lead sees. Click a running step to go to its agent; click a work's
// title to open its PLAN.md beside the focused pane.
//
// Opened with props.plan (`factory review <work>` does this), it is the Plan view instead: the
// dispatcher's PLAN.md rendered, with Approve and Request changes. Both answer the dispatcher's
// own session (props.dispatcher, its Herdr terminal) with `hc send`, so it carries on from there.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input } from "gpui-base";
import { theme, run, exec, appHome, layout, props, agents } from "herdr";

const HOME = appHome().replace(/\/\.config\/herdr-app\/?$/, "");
const TOOL = `${HOME}/.agents/skills/factory/bin/factory`;
const HC = `${HOME}/.local/bin/hc`; // the app's PATH may not have ~/.local/bin
// A result file reads as lines (one fact per line), so keep its line breaks, and turn its
// first line (VERDICT / HANDOFF / RULING) into a heading.
function prettyResult(text) {
  const lines = text.split("\n");
  const first = lines.findIndex((l) => l.trim());
  const m = first >= 0 && /^(VERDICT|HANDOFF|RULING):\s*(.*)$/.exec(lines[first].trim());
  if (m) {
    const rest = m[2];
    const sha = (/\bat ([0-9a-f]{7,40})\b/.exec(rest) ?? [])[1];
    const stage = (/\(([^)]+)\)\s*$/.exec(rest) ?? [])[1];
    const word = m[1] === "RULING" ? `Ruling: ${rest}`
      : /^APPROVE/i.test(rest) ? "✓ Approved" : /^CHANGES/i.test(rest) ? "✗ Changes requested"
      : /^ESCALATE/i.test(rest) ? "! Escalated" : /^DONE/i.test(rest) ? "✓ Done" : /^BLOCKED/i.test(rest) ? "! Blocked" : rest;
    lines[first] = `## ${word}${stage ? ` · ${stage}` : ""}${sha ? ` · \`${sha.slice(0, 9)}\`` : ""}\n`;
  }
  let code = false;
  return lines.map((l) => {
    if (/^\s*```/.test(l)) code = !code;
    return code || !l.trim() || /^#/.test(l) ? l : `${l}  `;
  }).join("\n");
}

// Open a markdown file rendered, as a tab: the Plan view for a plan, read-only for results.
function openDoc(path, title, extra = {}) {
  run("tab.new", { name: title, mod: "factory", focus: true, props: { plan: path, tool: TOOL, ...extra } });
}

const MARK = { waiting: "·", running: "▶", approved: "✓", changes: "✗", blocked: "!", skipped: "–" };

export default class Factory extends View {
  init(_props, cx) {
    if (props()?.plan) return this.initPlan(cx);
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
    const done = !live && s.result;
    return h_flex().id(`step-${i}-${s.id}`).h(22).px(7).gap(5).items_center().rounded(6).flex_none()
      .border(1).border_color(color + "66").bg(s.status === "running" ? color + "1f" : "#00000000")
      .text_size(11.5).text_color(s.status === "waiting" ? t.muted : t.foreground)
      .tooltip(`${s.role} on ${s.model} · ${s.status}${s.round ? ` · round ${s.round}` : ""}${s.note ? `\n${s.note}` : ""}${s.sha ? `\nat ${s.sha.slice(0, 9)}` : ""}${live ? "\nClick to go to its agent" : done ? "\nClick to read its result" : ""}`)
      .when(Boolean(live), (el) => el.cursor_pointer().hover((st) => st.bg(color + "33")).on_click(() => run("pane.focus", { terminal: s.agent })))
      .when(Boolean(done), (el) => el.cursor_pointer().hover((st) => st.bg(color + "33")).on_click(() => openDoc(s.result, `${s.id} result`)))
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
    const ref = `${w.project}/${w.id}`;
    const open = () => openDoc(w.plan, "Plan", { work: ref, dispatcher: w.dispatcher });
    const status = w.status === "planning" ? "waiting for Kyle" : w.status;
    return v_flex().gap(7).pb(14).mb(4).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().id(`work-${w.id}`).flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground)
          .cursor_pointer().on_click(open).tooltip(`${w.path}\nClick to open its plan`).child(w.title))
        .child(div().flex_none().px(7).py(1).rounded(8).text_size(11)
          .bg(w.status === "planning" ? (t.blocked ?? t.ansi3) + "33" : t.selected).text_color(t.muted).child(status))
        .child(h_flex().id(`open-${w.id}`).flex_none().h(22).px(8).items_center().rounded(6).cursor_pointer()
          .border(1).border_color(t.border).text_size(11.5).text_color(t.foreground)
          .hover((st) => st.bg(t.hover)).on_click(open).child("Open plan")))
      .child(div().text_size(11).text_color(t.dim).truncate().child(`${w.project} · ${w.last}`))
      .children(w.lanes.map((l) => this.lane(t, w, l)));
  }

  // ---------------------------------------------------------------- the Plan view

  initPlan(cx) {
    this.plan = props().plan;
    this.body = null;
    this.sent = null;
    this.changes = InputState.new({ placeholder: "What should change? (Enter sends it to the dispatcher)" });
    this.changes.on("submit", (_e, cx) => this.answer(cx, "changes"));
    this.readPlan(cx);
    cx.timer.every(5000, (cx) => this.readPlan(cx)); // the dispatcher re-renders after changes
  }

  readPlan(cx) {
    cx.spawn(async (cx) => {
      const r = await exec("cat", [this.plan], { timeout: 10000 }).catch(() => null);
      const raw = r?.code === 0 ? r.stdout : `Couldn't read ${this.plan}.`;
      const text = /PLAN\.md$/.test(this.plan) ? raw : prettyResult(raw);
      if (text !== this.body) { this.body = text; cx.notify(); }
    });
  }

  answer(cx, kind) {
    const { work, dispatcher, tool } = props();
    const note = this.changes.value().trim();
    if (kind === "changes" && !note) return;
    const text = kind === "approve"
      ? `Kyle approved the plan for ${work} in the Plan view. Run factory approve ${work} and carry on as the dispatcher.`
      : `Kyle asks for changes to the plan for ${work} (from the Plan view): ${note}. Revise plan.toml, then run factory review ${work} again.`;
    cx.spawn(async (cx) => {
      let r;
      if (dispatcher) r = await exec(HC, ["send", dispatcher, text], { timeout: 20000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      else if (kind === "approve") r = await exec("python3", [tool || TOOL, "approve", work], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      else r = { code: 1, stderr: "no dispatcher session to send changes to" };
      this.sent = r.code === 0
        ? (kind === "approve" ? (dispatcher ? "Approved. The dispatcher is taking it from here." : "Approved.") : "Sent. The plan will update here when the dispatcher revises it.")
        : `Couldn't send: ${(r.stderr || r.stdout || "").trim().slice(0, 160)}`;
      if (r.code === 0 && kind === "changes") this.changes.set_value("");
      cx.notify();
    });
  }

  renderPlan(t) {
    const isPlan = /PLAN\.md$/.test(this.plan);
    const waiting = isPlan && /\| \*\*Status\*\* \| Waiting for Kyle/.test(this.body ?? "");
    const button = (id, label, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(7).flex_none()
      .text_size(12.5).font_medium().cursor_pointer()
      .bg(primary ? t.accent : t.chrome).text_color(primary ? t.background : t.foreground)
      .border(1).border_color(primary ? t.accent : t.border)
      .hover((s) => s.opacity(0.85)).on_click((_e, cx) => action(cx)).child(label);
    return v_flex().id("plan").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(v_flex().id("plan-body").flex_1().min_h(0).overflow_y_scrollbar()
        .child(v_flex().w_full().max_w(860).mx_auto().px(32).py(26)
          .child(this.body === null ? div().text_color(t.dim).child("Reading the plan…") : TextView.markdown("plan-md", this.body).selectable(true))))
      .when(isPlan, (el) => el.child(v_flex().flex_none().gap(8).px(20).py(12).border_t(1).border_color(t.border).bg(t.chrome)
        .when(Boolean(this.sent), (el) => el.child(div().text_size(12).text_color(this.sent?.startsWith("Couldn't") ? t.ansi1 : t.ansi2).child(this.sent)))
        .when(!waiting && !this.sent, (el) => el.child(div().text_size(12).text_color(t.dim).child("This plan is already approved.")))
        .when(waiting, (el) => el.child(h_flex().gap(8).items_center()
          .child(h_flex().h(32).flex_1().min_w(0).px(10).items_center().rounded(7).border(1).border_color(t.border).bg(t.background)
            .child(Input.new(this.changes).flex_1().min_w(0).h_full().text_size(12.5).text_color(t.foreground)))
          .child(button("plan-changes", "Request changes", false, (cx) => this.answer(cx, "changes")))
          .child(button("plan-approve", "Approve", true, (cx) => this.answer(cx, "approve")))))));
  }

  // ---------------------------------------------------------------- the board

  // Factory steps by the agent running them, so a card can say "data review · Meter events".
  steps() {
    const map = {};
    for (const w of this.data?.works ?? [])
      for (const l of w.lanes)
        for (const s of l.steps)
          if (s.agent && s.status === "running") map[s.agent] = { work: w.title, lane: l.title, step: s.id, role: s.role, model: s.model };
    return map;
  }

  // The inbox: the factory's items, then any live agent that needs Kyle and isn't one of them.
  inboxItems() {
    const items = [...(this.data?.inbox ?? [])];
    const known = this.steps();
    for (const a of agents().filter((a) => a.status === "blocked")) {
      const f = known[a.address];
      items.unshift({ kind: "agent", title: f ? `${f.step} · ${f.lane} needs you` : `${a.pane_name || a.tab_name || a.program?.name || "An agent"} needs you`,
        detail: `${a.space_name} · ${(a.title || "").replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 90)}`, pane: a.pane });
    }
    return items;
  }

  inbox(t) {
    const items = this.inboxItems();
    if (!items.length) return [this.empty(t, "Nothing waits on you.", "Questions, blocked lanes, plans to approve and agents that need you show up here.")];
    const look = { agent: ["?", t.blocked ?? t.ansi3], question: ["?", t.blocked ?? t.ansi3], blocked: ["!", t.ansi1], ruling: ["◆", t.ansi3], plan: ["✎", t.accent] };
    return items.map((it, i) => {
      const [glyph, color] = look[it.kind] ?? ["·", t.dim];
      const open = () => {
        if (it.pane) return run("pane.focus", { pane: it.pane });
        if (it.kind === "plan") {
          const w = (this.data?.works ?? []).find((x) => `${x.project}/${x.id}` === it.work);
          return openDoc(it.open, "Plan", { work: it.work, dispatcher: w?.dispatcher });
        }
        if (it.kind === "ruling") { this.tab = "work"; return; }
        if (it.open) openDoc(it.open, it.step ? `${it.step} result` : "Result");
      };
      return h_flex().id(`inbox-${i}`).gap(10).px(10).py(9).rounded(8).items_start().cursor_pointer()
        .border(1).border_color(color + "55").bg(color + "0d").hover((s) => s.bg(color + "1f"))
        .on_click((_e, cx) => { open(); cx.notify(); })
        .child(h_flex().size(20).flex_none().rounded(10).items_center().justify_center().bg(color + "33").text_color(color).font_bold().text_size(11).child(glyph))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(12.5).font_medium().text_color(t.foreground).child(it.title))
          .child(div().text_size(11).text_color(t.dim).truncate().child(it.detail ?? "")));
    });
  }

  agentsGrid(t) {
    const order = { blocked: 0, working: 1, done: 2, idle: 3 };
    const list = [...agents()].sort((a, b) => (order[a.status] ?? 4) - (order[b.status] ?? 4) || b.seq - a.seq);
    if (!list.length) return [this.empty(t, "No agents running.", "Agents started in any project, by you or the factory, show here.")];
    const known = this.steps();
    const tone = { blocked: t.blocked ?? t.ansi3, working: t.working ?? t.ansi4, done: t.ansi2, idle: t.dim };
    const label = { blocked: "needs you", working: "working", done: "done", idle: "idle" };
    const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
    return [h_flex().flex_wrap().gap(8).children(list.map((a) => {
      const f = known[a.address];
      const color = tone[a.status] ?? t.dim;
      const name = f ? `${f.step} · ${f.lane}` : a.pane_name || (/^\d+$/.test(a.tab_name) ? clean(a.title) : a.tab_name) || a.program?.name || "Agent";
      const who = f ? `${f.role} · ${f.model === "claude" ? "Claude" : "Codex"}` : a.program?.name ?? a.app ?? "";
      return v_flex().id(`agent-${a.address}`).w(186).gap(4).px(10).py(9).rounded(8).cursor_pointer()
        .border(1).border_color(a.focused ? t.accent : color + "55").bg(a.status === "blocked" ? color + "14" : t.chrome)
        .hover((s) => s.bg(color + "1f")).on_click(() => run("pane.focus", { pane: a.pane }))
        .tooltip(`${a.space_name} · ${a.tab_name}\n${clean(a.title)}\nClick to go to it`)
        .child(h_flex().gap(6).items_center()
          .child(div().size(7).flex_none().rounded(4).bg(color))
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(name)))
        .child(div().text_size(11).text_color(t.muted).truncate().child(f ? f.work : a.space_name))
        .child(div().text_size(11).text_color(t.dim).truncate().child(who))
        .child(div().text_size(11).text_color(color).child(label[a.status] ?? a.status));
    }))];
  }

  empty(t, line, hint) {
    return v_flex().gap(6).py(6).text_color(t.muted).child(div().child(line)).child(div().text_size(11.5).text_color(t.dim).child(hint));
  }

  render() {
    const t = theme();
    if (this.plan) return this.renderPlan(t);
    const works = this.data?.works ?? [];
    const inboxCount = this.inboxItems().length;
    this.tab ??= inboxCount ? "inbox" : "agents";
    const tabs = [["inbox", "Inbox", inboxCount], ["agents", "Agents", agents().length], ["work", "Runs", works.length]];
    const tabEl = ([id, name, n]) => h_flex().id(`tab-${id}`).h(28).px(9).gap(5).items_center().rounded(6).cursor_pointer()
      .bg(this.tab === id ? t.selected : "#00000000").text_color(this.tab === id ? t.foreground : t.muted).text_size(12)
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.tab = id; if (id !== "agents") this.load(cx); cx.notify(); })
      .child(name)
      .when(n > 0, (el) => el.child(div().px(5).rounded(7).text_size(10.5)
        .bg(id === "inbox" ? (t.blocked ?? t.ansi3) + "40" : t.hover).text_color(id === "inbox" ? t.foreground : t.dim).child(String(n))));
    const body = this.error ? [div().text_size(12).text_color(t.ansi1).child(`Couldn't read the factory: ${this.error}`)]
      : !this.data && this.tab !== "agents" ? [div().text_color(t.dim).child("Reading…")]
      : this.tab === "inbox" ? this.inbox(t)
      : this.tab === "agents" ? this.agentsGrid(t)
      : works.length ? works.map((w) => this.work(t, w))
      : [this.empty(t, "No factory work yet.", "Ask a Claude session to dispatch a piece of work (the factory skill); it shows here once planned.")];
    return v_flex().id("factory").size_full().min_h(0).rounded(10).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(12.5)
      .child(h_flex().h(44).flex_none().pl(14).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg("mods/factory/factory.svg").size(16).flex_none().text_color(t.foreground))
        .child(div().text_size(14).font_semibold().child("Factory"))
        .child(h_flex().flex_1().gap(2).pl(6).children(tabs.map(tabEl)))
        .child(div().id("factory-close").size(26).flex().items_center().justify_center().rounded(6).text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => run("layout.hide", { id: "factory-panel" }))
          .child(svg("mods/pane/close.svg").size(13))))
      .child(v_flex().id("factory-list").flex_1().min_h(0).overflow_y_scrollbar().px(12).py(12).gap(8).children(body));
  }
}
