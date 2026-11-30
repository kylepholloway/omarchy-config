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

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input } from "gpui-base";
import { theme, run, exec, appHome, layout, props, agents, shared } from "herdr";
import { renderMap, renderCanvas, flowLayout } from "./map.js";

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

// A run's Map (map.js), and the whole Factory, each as a full tab.
function openMap(ref, title) { run("tab.new", { name: `Map · ${title}`, mod: "factory", focus: true, props: { map: ref } }); }
function openFlow(name) { run("tab.new", { name: `Flow · ${name}`, mod: "factory", focus: true, props: { flow: name } }); }
function openFull() { run("tab.new", { name: "Factory", mod: "factory", focus: true, props: { full: true } }); run("layout.hide", { id: "factory-panel" }); }

// Open a markdown file rendered, as a tab: the Plan view for a plan, read-only for results.
function openDoc(path, title, extra = {}) {
  run("tab.new", { name: title, mod: "factory", focus: true, props: { plan: path, tool: TOOL, ...extra } });
}

const MARK = { waiting: "·", running: "▶", approved: "✓", changes: "✗", blocked: "!", skipped: "–" };

export default class Factory extends View {
  init(_props, cx) {
    if (props()?.plan) return this.initPlan(cx);
    if (props()?.flow) return this.initFlow(cx, props().flow);
    this.mapRef = props()?.map ?? null;
    this.full = Boolean(props()?.full || this.mapRef);
    this.data = null;
    this.error = null;
    this.flowData = null;
    this.newFlow = InputState.new({ placeholder: "new flow name, e.g. mobile" });
    this.load(cx);
    this.loadFlows(cx);
    // Only while the panel is shown: a hidden panel does no work.
    cx.timer.every(this.mapRef ? 8000 : 15000, (cx) => { if (this.full || this.shown()) this.load(cx); });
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

  // ---------------------------------------------------------------- runs: one card each

  // A station: its role's icon, its step, and the model working it (its logo, top right).
  station(t, s, key, opts = {}) {
    const color = this.tone(t, s.status);
    const live = s.status === "running" && s.agent;
    const done = !live && s.result;
    const lit = s.status !== "waiting";
    return v_flex().id(`st-${key}`).relative().flex_none().w(72).pt(9).pb(7).gap(4).rounded(9).items_center()
      .border(1).border_color(lit ? color + "aa" : t.border).bg(s.status === "running" ? color + "24" : lit ? color + "10" : t.background)
      .when(Boolean(opts.ghost), (el) => el.opacity(0.7))
      .tooltip(`${s.role}${s.model ? ` on ${s.model === "claude" ? "Claude" : "Codex"}` : ""} · ${s.status ?? "step"}${s.round ? ` · round ${s.round}` : ""}${s.note ? `\n${s.note}` : ""}${s.sha ? `\nat ${s.sha.slice(0, 9)}` : ""}${live ? "\nClick to go to its agent" : done ? "\nClick to read its result" : ""}`)
      .when(Boolean(live || done), (el) => el.cursor_pointer().hover((st) => st.bg(color + "33")))
      .on_click((_e, cx) => { cx.stop_propagation(); if (live) run("pane.focus", { terminal: s.agent }); else if (done) openDoc(s.result, `${s.id} result`); })
      .when(Boolean(s.model), (el) => el.child(div().absolute().top(4).right(4).child(image(`icons/${s.model}.svg`).size(11))))
      .when(s.status === "approved", (el) => el.child(div().absolute().top(3).left(5).text_size(10).font_bold().text_color(color).child("✓")))
      .child(s.status === "running" ? svg("mods/workspace-chrome/spinner.svg").size(16).text_color(color).spin(900)
        : svg(`mods/factory/icons/${s.role}.svg`).size(16).text_color(lit ? color : t.muted))
      .child(div().max_w(64).truncate().text_size(11).font_medium().text_color(lit ? t.foreground : t.muted).child(s.id));
  }

  // Stations joined by chevrons, lit up to where the line is.
  conveyor(t, steps, keyOf, opts = {}) {
    const parts = [];
    steps.forEach((s, i) => {
      if (i) parts.push(svg("mods/factory/icons/chevron.svg").size(12).flex_none().mx(1)
        .text_color(steps[i - 1].status === "approved" ? opts.color ?? t.ansi2 : t.dim));
      parts.push(opts.render ? opts.render(s, i) : this.station(t, s, keyOf(i), opts));
    });
    return h_flex().items_center().flex_wrap().gap_y(6).children(parts);
  }

  chip(t, text, color) {
    return div().flex_none().px(6).py(1).rounded(6).text_size(10.5).bg((color ?? t.dim) + "22").text_color(color ?? t.muted).child(text);
  }

  line(t, w, l, color) {
    const stuck = l.steps.some((s) => s.status === "blocked") || /limit|ruling/.test(l.next);
    const done = l.steps.every((s) => s.status === "approved" || s.status === "skipped");
    const spec = l.flow ? `${l.flow} flow` : null;
    return v_flex().gap(8)
      .child(h_flex().gap(7).items_center()
        .child(div().flex_none().text_size(12.5).font_medium().text_color(t.foreground).child(l.title))
        .when(Boolean(spec), (el) => el.child(this.chip(t, spec)))
        .child(div().flex_1())
        .child(div().flex_none().text_size(10.5).text_color(t.dim).child(`${l.repo}${l.round ? ` · fix round ${l.round}` : ""}`)))
      .child(this.conveyor(t, l.steps, (i) => `${w.id}-${l.id}-${i}`, { color, ghost: l.planned }))
      .when(!l.planned && !done, (el) => el.child(div().text_size(11).truncate()
        .text_color(stuck ? (t.blocked ?? t.ansi1) : t.muted).child(l.next)));
  }

  work(t, w) {
    const ref = `${w.project}/${w.id}`;
    const open = () => openMap(ref, w.title);
    const openPlan = () => openDoc(w.plan, "Plan", { work: ref, dispatcher: w.dispatcher });
    const brand = Object.values(shared("brand.info") ?? {}).find((b) => b.name === w.project_name) ?? {};
    const color = /^#[0-9a-f]{6}$/i.test(brand.color ?? "") ? brand.color : t.accent.slice(0, 7);
    const steps = w.lanes.filter((l) => !l.planned).flatMap((l) => l.steps).filter((s) => s.status !== "skipped");
    const approved = steps.filter((s) => s.status === "approved").length;
    const running = steps.filter((s) => s.status === "running").length;
    const planning = w.status === "planning";
    const finished = steps.length > 0 && approved === steps.length;
    const mins = w.created ? Math.max(0, Math.round((Date.now() - Date.parse(w.created)) / 60000)) : null;
    const ago = mins === null ? "" : mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
    const pill = finished ? ["ready to ship", t.ansi2] : running ? [`${running} on the line`, t.working ?? t.ansi4] : [w.status, t.dim];
    const logo = brand.logo ? image(brand.logo).size(32).rounded(8).flex_none()
      : h_flex().size(32).rounded(8).flex_none().bg(color).items_center().justify_center().text_size(15).font_bold().text_color("#ffffff").child((w.project_name ?? "?")[0].toUpperCase());
    const meta = [w.project_name, w.size, `${w.lanes.length} lane${w.lanes.length === 1 ? "" : "s"}`,
      steps.length ? `${approved}/${steps.length} stations` : "", ago].filter(Boolean).join(" · ");
    return v_flex().id(`run-${w.id}`).rounded(12).cursor_pointer()
      .border(1).border_color(color + (planning ? "dd" : "66")).bg(t.chrome)
      .hover((st) => st.border_color(color)).on_click(open).tooltip(`${w.path}\nClick to open it live: its flows, lanes and agents`)
      .child(v_flex().gap(14).p(14)
        .child(h_flex().gap(11).items_center()
          .child(logo)
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(div().truncate().text_size(14).font_semibold().text_color(t.foreground).child(w.title))
            .child(div().truncate().text_size(11).text_color(t.dim).child(meta)))
          .child(planning
            ? h_flex().id(`review-${w.id}`).flex_none().h(28).px(12).items_center().rounded(7).bg(t.accent).text_color(t.background)
              .text_size(12).font_semibold().hover((st) => st.opacity(0.85)).on_click((_e, cx) => { cx.stop_propagation(); openPlan(); }).child("Review plan")
            : div().flex_none().px(8).py(2).rounded(9).text_size(10.5).font_medium().bg(pill[1] + "2e").text_color(pill[1]).child(pill[0])))
        .children(w.lanes.flatMap((l, i) => [
          ...(i ? [div().h(1).bg(t.border)] : []),
          this.line(t, w, l, color),
        ])));
  }

  brandOf(t, w) {
    const brand = Object.values(shared("brand.info") ?? {}).find((b) => b.name === w.project_name) ?? {};
    return { brand, color: /^#[0-9a-f]{6}$/i.test(brand.color ?? "") ? brand.color : t.accent.slice(0, 7) };
  }

  renderMapTab(t) {
    const w = (this.data?.works ?? []).find((x) => `${x.project}/${x.id}` === this.mapRef);
    if (!w) return v_flex().size_full().bg(t.background).p(24).text_color(t.dim).child(this.data ? `No run ${this.mapRef}.` : "Reading…");
    const { brand, color } = this.brandOf(t, w);
    const steps = w.lanes.filter((l) => !l.planned).flatMap((l) => l.steps).filter((s) => s.status !== "skipped");
    const approved = steps.filter((s) => s.status === "approved").length;
    const ref = this.mapRef;
    return v_flex().id("map").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(h_flex().h(56).flex_none().px(18).gap(12).items_center().border_b(1).border_color(t.border).bg(t.chrome)
        .child(brand.logo ? image(brand.logo).size(30).rounded(8).flex_none() : div().size(30).rounded(8).bg(color).flex_none())
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_size(15).font_semibold().child(w.title))
          .child(div().truncate().text_size(11.5).text_color(t.dim).child([w.project_name, w.size, `${w.lanes.length} lanes`, steps.length ? `${approved}/${steps.length} stations` : "not started", w.last].filter(Boolean).join(" · "))))
        .child(this.small(t, "map-plan", "Open plan", () => openDoc(w.plan, "Plan", { work: ref, dispatcher: w.dispatcher }), w.status === "planning")))
      .child(renderMap(t, this, w, {
        color, tone: (t2, st) => this.tone(t2, st),
        openStep: (s) => { if (s.status === "running" && s.agent) run("pane.focus", { terminal: s.agent }); else if (s.result) openDoc(s.result, `${s.id} result`); },
      }));
  }

  // ---------------------------------------------------------------- flows

  loadFlows(cx) {
    cx.spawn(async (cx) => {
      const r = await exec("python3", [TOOL, "flows"], { timeout: 30000 }).catch(() => null);
      try { this.flowData = JSON.parse(r.stdout); } catch { this.flowNote = "Couldn't read the flows."; }
      if (this.flowName && this.flowData && !this.draft) this.resetDraft();
      cx.notify();
    });
  }

  small(t, id, label, action, primary = false) {
    return h_flex().id(id).flex_none().h(26).px(10).items_center().rounded(6).cursor_pointer().text_size(11.5)
      .border(1).border_color(primary ? t.accent : t.border).bg(primary ? t.accent : t.background)
      .text_color(primary ? t.background : t.foreground).font_medium()
      .hover((st) => st.opacity(0.8)).on_click((_e, cx) => { action(cx); cx.notify(); }).child(label);
  }

  // The Flows tab: one card per flow; click opens its canvas.
  flows(t) {
    const d = this.flowData;
    if (!d) return [div().text_color(t.dim).child("Reading flows…")];
    const card = (f) => v_flex().id(`flow-${f.name}`).gap(10).p(14).rounded(12).border(1).border_color(t.border).bg(t.chrome)
      .cursor_pointer().hover((st) => st.border_color(t.accent)).on_click(() => openFlow(f.name)).tooltip("Open its canvas to edit it")
      .child(h_flex().gap(8).items_center()
        .child(svg("mods/factory/icons/flows.svg").size(15).flex_none().text_color(t.accent))
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child(f.name))
        .child(div().text_size(11).text_color(t.dim).child(`${f.steps.length} stations · ${f.max_fix_rounds} fix rounds`)))
      .child(h_flex().gap(4).items_center().flex_wrap().children(f.steps.flatMap((st, i) => [
        ...(i ? [svg("mods/factory/icons/chevron.svg").size(11).text_color(t.dim)] : []),
        h_flex().gap(4).items_center().px(7).py(3).rounded(6).border(1).border_color(t.border).bg(t.background)
          .child(svg(`mods/factory/icons/${st.role}.svg`).size(12).text_color(st.role === "builder" ? t.ansi2 : t.muted))
          .child(div().text_size(11).text_color(t.foreground).child(st.id))
          .when((st.skills ?? []).length > 0, (el) => el.child(div().text_size(10).text_color(t.dim).child(`+${st.skills.length}`))),
      ])))
      .child(h_flex().gap(6).items_start()
        .child(div().flex_none().text_size(11).text_color(t.dim).child("Used for"))
        .child(div().flex_1().min_w(0).text_size(11).text_color(f.used_for ? t.muted : t.dim).child(f.used_for || "not set: the dispatcher won't pick it"))
        .child(h_flex().flex_none().gap(4).items_center().px(6).py(1).rounded(6).bg(t.hover)
          .child(image(`icons/${f.builds_with}.svg`).size(10)).child(div().text_size(10.5).text_color(t.muted).child(`builds with ${f.builds_with === "claude" ? "Claude" : "Codex"}`))));
    const create = (cx) => {
      const name = this.newFlow.value().trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
      if (!name) return;
      cx.spawn(async (cx) => {
        const r = await exec("python3", [TOOL, "flow-save", name, JSON.stringify([{ id: "build", role: "builder" }])], { timeout: 30000 }).catch(() => null);
        if (r?.code === 0) { this.newFlow.set_value(""); this.loadFlows(cx); openFlow(name); }
        else this.flowNote = (r?.stderr ?? "Couldn't make it.").replace(/^factory: /, "");
        cx.notify();
      });
    };
    return [
      ...(this.flowNote ? [div().text_size(11.5).text_color(t.muted).child(this.flowNote)] : []),
      div().text_size(11.5).text_color(t.dim).child("One flow per kind of work. The dispatcher sends each part of a task to the flow whose \"used for\" fits; its build station's model builds and the other model reviews. Click a flow to edit it on its canvas."),
      ...d.flows.map(card),
      h_flex().gap(8).items_center().px(14).py(10).rounded(12).border(1).border_color(t.border)
        .child(h_flex().h(28).flex_1().min_w(0).px(9).items_center().rounded(7).border(1).border_color(t.border).bg(t.background)
          .child(Input.new(this.newFlow).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground)))
        .child(this.small(t, "new-flow", "New flow", create, true)),
    ];
  }

  // ---------------------------------------------------------------- a flow's canvas: edit it

  initFlow(cx, name) {
    this.flowName = name;
    this.flowData = null;
    this.usedFor = InputState.new({ placeholder: "What kind of work is this flow for? The dispatcher routes by it." });
    this.lens = InputState.new({ placeholder: "How the builder should approach this kind of work" });
    // A change while resetDraft fills them in isn't an edit.
    this.usedFor.on("change", (_e, cx) => { if (!this.filling) { this.dirty = true; cx.notify(); } });
    this.lens.on("change", (_e, cx) => { if (!this.filling) { this.dirty = true; cx.notify(); } });
    this.draft = null;
    this.sel = null;
    this.adding = false;
    this.loadFlows(cx);
  }

  resetDraft() {
    const f = this.flowData.flows.find((x) => x.name === this.flowName);
    this.draft = f ? { steps: f.steps.map((s) => ({ ...s, skills: [...(s.skills ?? [])] })), max: f.max_fix_rounds, builds_with: f.builds_with }
      : { steps: [{ id: "build", role: "builder", skills: [] }], max: 3, builds_with: "codex" };
    this.filling = true;
    this.usedFor?.set_value(f?.used_for ?? "");
    this.lens?.set_value(f?.lens ?? "");
    this.filling = false;
    this.dirty = false;
  }

  addStation(role) {
    const base = { reviewer: "review", "design-reviewer": "design", "data-reviewer": "data", "workflow-reviewer": "workflow" }[role] ?? role;
    let id = base, n = 2;
    while (this.draft.steps.some((s) => s.id === id)) id = `${base}-${n++}`;
    this.draft.steps.push({ id, role, skills: [] });
    this.sel = this.draft.steps.length - 1;
    this.adding = false;
    this.dirty = true;
  }

  saveDraft(cx) {
    cx.spawn(async (cx) => {
      const lens = this.lens.value().trim();
      const steps = this.draft.steps.map(({ id, role, skills, min_size }) => ({ id, role, skills, min_size, ...(role === "builder" && lens ? { lens } : {}) }));
      const r = await exec("python3", [TOOL, "flow-save", this.flowName, JSON.stringify(steps), "--max-fix-rounds", String(this.draft.max),
        "--used-for", this.usedFor.value().trim(), "--builds-with", this.draft.builds_with], { timeout: 30000 })
        .catch((e) => ({ code: 1, stderr: String(e) }));
      this.flowNote = r.code === 0 ? "Saved. Commit it in omarchy-config to share it with your other machines." : (r.stderr || r.stdout || "").replace(/^factory: /, "").trim();
      if (r.code === 0) { this.dirty = false; this.loadFlows(cx); }
      cx.notify();
    });
  }

  flowNode(t, n, z, box) {
    const tx = (v) => v * z;
    if (n.kind === "add") {
      return box.border(1).border_color(this.adding ? t.accent : t.accent + "66").bg(this.adding ? t.accent + "1a" : t.background)
        .cursor_pointer().hover((st) => st.bg(t.accent + "1a"))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.adding = true; this.sel = null; cx.notify(); })
        .child(h_flex().size_full().items_center().justify_center().text_size(tx(13)).font_medium().text_color(t.accent).child("+ Add station"));
    }
    const s = n.s, on = this.sel === n.j, build = s.role === "builder";
    const tone = build ? t.ansi2 : t.ansi4 ?? t.accent;
    return box.border(on ? 2 : 1).border_color(on ? t.accent : tone + "88").bg(on ? t.accent + "14" : t.chrome).px(tx(13)).py(tx(11))
      .cursor_pointer().hover((st) => st.border_color(t.accent))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); this.sel = n.j; this.adding = false; cx.notify(); })
      .child(v_flex().gap(tx(6))
        .child(h_flex().gap(tx(6)).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(tx(9.5)).font_family("monospace").text_color(t.dim).child(s.role.toUpperCase()))
          .when(build, (el) => el.child(image(`icons/${this.draft.builds_with}.svg`).size(tx(12)).flex_none()))
          .child(div().flex_none().px(tx(5)).rounded(tx(5)).text_size(tx(9.5)).bg(tone + "26").text_color(tone)
            .child(build ? `builds · ${this.draft.builds_with === "claude" ? "Claude" : "Codex"}` : `reviews · ${this.draft.builds_with === "claude" ? "Codex" : "Claude"}`)))
        .child(h_flex().gap(tx(8)).items_center()
          .child(svg(`mods/factory/icons/${s.role}.svg`).size(tx(17)).text_color(tone))
          .child(div().flex_1().min_w(0).truncate().text_size(tx(15)).font_semibold().text_color(t.foreground).child(s.id)))
        .when(!build && (s.min_size ?? "small") !== "small", (el) => el.child(div().text_size(tx(10)).text_color(t.ansi3)
          .child(s.min_size === "high" ? "high-risk lanes only" : "standard and high lanes")))
        .child(h_flex().gap(tx(4)).flex_wrap().children((s.skills ?? []).length
          ? s.skills.map((k) => div().px(tx(6)).py(tx(1)).rounded(tx(5)).text_size(tx(10)).bg(t.hover).text_color(t.muted).child(k))
          : [div().text_size(tx(10)).text_color(t.dim).child("no extra skills")])));
  }

  inspector(t) {
    const d = this.flowData, f = this.draft;
    const panel = v_flex().id("inspector").absolute().right(14).top(60).bottom(14).w(300).gap(10).p(14).rounded(10)
      .border(1).border_color(t.border).bg(t.chrome).overflow_y_scrollbar()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_scroll_wheel((_e, cx) => cx.stop_propagation());
    const head = (text) => div().text_size(10.5).font_family("monospace").text_color(t.dim).child(text);
    const roleRow = (r, current, pick) => h_flex().id(`pick-${r.name}`).gap(8).items_start().px(8).py(7).rounded(7).cursor_pointer()
      .border(1).border_color(current ? t.accent : t.border).bg(current ? t.accent + "14" : t.background)
      .hover((st) => st.border_color(t.accent)).on_click((_e, cx) => { pick(); cx.notify(); })
      .child(svg(`mods/factory/icons/${r.name}.svg`).size(14).flex_none().mt(1).text_color(current ? t.accent : t.muted))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(12).font_medium().text_color(t.foreground).child(r.name))
        .child(div().text_size(10.5).text_color(t.dim).child(r.description.slice(0, 120))));
    if (this.adding) {
      return panel.child(div().text_size(13.5).font_semibold().text_color(t.foreground).child("Add a station"))
        .child(div().text_size(11).text_color(t.dim).child("Pick the agent that works it. It always runs on the other model from the builder."))
        .child(head("AGENTS"))
        .children(d.roles.filter((r) => r.name !== "builder").map((r) => roleRow(r, false, () => this.addStation(r.name))));
    }
    const i = this.sel, s = f.steps[i];
    if (!s) return null;
    const build = s.role === "builder";
    const move = (dlt) => { const j = i + dlt; if (j < 1 || j >= f.steps.length) return; [f.steps[i], f.steps[j]] = [f.steps[j], f.steps[i]]; this.sel = j; this.dirty = true; };
    return panel
      .child(h_flex().gap(8).items_center()
        .child(svg(`mods/factory/icons/${s.role}.svg`).size(16).text_color(t.accent))
        .child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground).child(s.id))
        .child(div().id("insp-close").px(6).text_color(t.dim).cursor_pointer().on_click((_e, cx) => { this.sel = null; cx.notify(); }).child("×")))
      .child(div().text_size(11).text_color(t.dim).child(build ? "The builder: always first; fix rounds come back here." : "A review: runs on the other model from the builder."))
      .when(build, (el) => el.child(head("BUILDS WITH"))
        .child(h_flex().gap(6).children(["claude", "codex"].map((m) => h_flex().id(`bw-${m}`).gap(6).items_center().px(10).py(6).rounded(7).cursor_pointer()
          .border(1).border_color(f.builds_with === m ? t.accent : t.border).bg(f.builds_with === m ? t.accent + "14" : t.background)
          .on_click((_e, cx) => { f.builds_with = m; this.dirty = true; cx.notify(); })
          .child(image(`icons/${m}.svg`).size(13)).child(div().text_size(12).text_color(t.foreground).child(m === "claude" ? "Claude" : "Codex")))))
        .child(div().text_size(10.5).text_color(t.dim).child("Every review station runs on the other one."))
        .child(head("LENS"))
        .child(h_flex().h(30).px(9).items_center().rounded(7).border(1).border_color(t.border).bg(t.background)
          .child(Input.new(this.lens).flex_1().min_w(0).h_full().text_size(11.5).text_color(t.foreground))))
      .when(!build, (el) => el.child(head("RUNS FOR"))
        .child(h_flex().gap(6).children([["small", "every lane"], ["standard", "standard +"], ["high", "high only"]].map(([v2, text]) => {
          const on = (s.min_size ?? "small") === v2;
          return h_flex().id(`size-${v2}`).px(9).py(5).rounded(7).cursor_pointer().text_size(11.5)
            .border(1).border_color(on ? t.accent : t.border).bg(on ? t.accent + "14" : t.background).text_color(t.foreground)
            .on_click((_e, cx) => { s.min_size = v2; this.dirty = true; cx.notify(); }).child(text);
        })))
        .child(div().text_size(10.5).text_color(t.dim).child("A lane's size comes from the plan: small, standard or high risk.")))
      .when(!build, (el) => el.child(head("AGENT"))
        .children(d.roles.filter((r) => r.name !== "builder").map((r) => roleRow(r, r.name === s.role, () => { s.role = r.name; this.dirty = true; }))))
      .child(head("SKILLS (FROM SKILLSHARE)"))
      .children(d.skills.filter((k) => k.name !== "factory").map((k) => {
        const on = (s.skills ?? []).includes(k.name);
        return h_flex().id(`sk-${k.name}`).gap(8).items_start().px(8).py(6).rounded(7).cursor_pointer()
          .border(1).border_color(on ? t.accent : t.border).bg(on ? t.accent + "14" : t.background)
          .hover((st) => st.border_color(t.accent))
          .on_click((_e, cx) => { s.skills = on ? s.skills.filter((x) => x !== k.name) : [...(s.skills ?? []), k.name]; this.dirty = true; cx.notify(); })
          .child(div().size(14).flex_none().mt(1).rounded(4).border(1).border_color(on ? t.accent : t.border).bg(on ? t.accent : "#00000000")
            .text_size(10).text_color(t.background).flex().items_center().justify_center().child(on ? "✓" : ""))
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(div().text_size(12).text_color(t.foreground).child(k.name))
            .child(div().text_size(10.5).text_color(t.dim).child(k.description.slice(0, 110))));
      }))
      .when(!build, (el) => el.child(h_flex().gap(6).pt(6)
        .child(this.small(t, "mv-left", "‹ Earlier", () => move(-1)))
        .child(this.small(t, "mv-right", "Later ›", () => move(1)))
        .child(div().flex_1())
        .child(this.small(t, "remove", "Remove", () => { f.steps.splice(i, 1); this.sel = null; this.dirty = true; }))));
  }

  renderFlowTab(t) {
    const d = this.flowData, f = this.draft;
    if (!d || !f) return v_flex().size_full().bg(t.background).p(24).text_color(t.dim).child(this.flowNote ?? "Reading the flow…");
    const geo = flowLayout(f.steps, true);
    return v_flex().id("flow").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(h_flex().h(56).flex_none().px(18).gap(10).items_center().border_b(1).border_color(t.border).bg(t.chrome)
        .child(svg("mods/factory/icons/flows.svg").size(18).text_color(t.accent))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(15).font_semibold().child(`${this.flowName} flow`))
          .child(h_flex().gap(6).items_center().pt(2)
            .child(div().flex_none().text_size(11).text_color(t.dim).child("Used for"))
            .child(h_flex().h(24).flex_1().min_w(0).max_w(560).px(8).items_center().rounded(6).border(1).border_color(t.border).bg(t.background)
              .child(Input.new(this.usedFor).flex_1().min_w(0).h_full().text_size(11.5).text_color(t.foreground)))))
        .child(div().text_size(11).text_color(t.dim).child("Fix rounds before a ruling"))
        .child(this.small(t, "less", "−", () => { f.max = Math.max(1, f.max - 1); this.dirty = true; }))
        .child(div().w(16).text_center().text_size(12.5).child(String(f.max)))
        .child(this.small(t, "more", "+", () => { f.max = Math.min(9, f.max + 1); this.dirty = true; }))
        .when(Boolean(this.flowNote), (el) => el.child(div().max_w(260).truncate().text_size(11).text_color(t.muted).child(this.flowNote)))
        .when(this.dirty, (el) => el.child(this.small(t, "discard", "Discard", () => { this.resetDraft(); this.sel = null; this.flowNote = null; }))
          .child(this.small(t, "save", "Save flow", (cx) => this.saveDraft(cx), true))))
      .child(renderCanvas(t, this, geo, {
        key: `flow:${this.flowName}`, legend: false, color: t.ansi2,
        node: (n, z, box) => this.flowNode(t, n, z, box),
        overlay: this.adding || this.sel !== null ? this.inspector(t) : null,
      }));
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
      ? `Kyle approved the plan for ${work} in the Plan view. Run factory approve ${work}, make the tickets if the project has a tracker, then factory lead ${work} to start its lead.`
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
    if (this.flowName) return this.renderFlowTab(t);
    if (this.mapRef) return this.renderMapTab(t);
    const works = this.data?.works ?? [];
    const inboxCount = this.inboxItems().length;
    if (this.tab === "work") this.tab = null;
    this.tab ??= inboxCount ? "inbox" : "agents";
    // A fleet's live view (its Map) opens from its lead's card in the sidebar; there is no Runs list.
    const tabs = [["inbox", "Inbox", inboxCount], ["agents", "Agents", agents().length], ["flows", "Flows", this.flowData?.flows.length ?? 0]];
    const tabEl = ([id, name, n]) => h_flex().id(`tab-${id}`).h(28).px(9).gap(5).items_center().rounded(6).cursor_pointer()
      .bg(this.tab === id ? t.selected : "#00000000").text_color(this.tab === id ? t.foreground : t.muted).text_size(12)
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.tab = id; if (id === "flows") this.loadFlows(cx); else if (id !== "agents") this.load(cx); cx.notify(); })
      .child(name)
      .when(n > 0, (el) => el.child(div().px(5).rounded(7).text_size(10.5)
        .bg(id === "inbox" ? (t.blocked ?? t.ansi3) + "40" : t.hover).text_color(id === "inbox" ? t.foreground : t.dim).child(String(n))));
    const body = this.error ? [div().text_size(12).text_color(t.ansi1).child(`Couldn't read the factory: ${this.error}`)]
      : !this.data && this.tab !== "agents" && this.tab !== "flows" ? [div().text_color(t.dim).child("Reading…")]
      : this.tab === "inbox" ? this.inbox(t)
      : this.tab === "agents" ? this.agentsGrid(t)
      : this.tab === "flows" ? this.flows(t)
      : works.length ? [this.full ? h_flex().flex_wrap().gap(14).items_start().children(works.map((w) => div().w(620).child(this.work(t, w))))
        : v_flex().gap(12).children(works.map((w) => this.work(t, w)))]
      : [this.empty(t, "No factory work yet.", "Ask a Claude session to dispatch a piece of work (the factory skill); it shows here once planned.")];
    return v_flex().id("factory").size_full().min_h(0).overflow_hidden()
      .when(!this.full, (el) => el.rounded(10).border_1().border_color(t.border))
      .bg(t.background).text_color(t.foreground).text_size(12.5)
      .child(h_flex().h(44).flex_none().pl(14).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg("mods/factory/factory.svg").size(16).flex_none().text_color(t.foreground))
        .child(div().text_size(14).font_semibold().child("Factory"))
        .child(h_flex().flex_1().gap(2).pl(6).children(tabs.map(tabEl)))
        .when(!this.full, (el) => el
          .child(div().id("factory-expand").size(26).flex().items_center().justify_center().rounded(6).text_color(t.dim).tooltip("Open the Factory full size, as a tab")
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => openFull())
            .child(svg("mods/factory/icons/expand.svg").size(13)))
          .child(div().id("factory-close").size(26).flex().items_center().justify_center().rounded(6).text_color(t.dim)
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => run("layout.hide", { id: "factory-panel" }))
            .child(svg("mods/pane/close.svg").size(13)))))
      .child(v_flex().id("factory-list").flex_1().min_h(0).overflow_y_scrollbar().px(12).py(12).gap(8).children(body));
  }
}
