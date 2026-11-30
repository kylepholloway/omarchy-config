// Fleet: every live agent in the project as cards, in the side panel beside Files and
// Changes (cmd-shift-a on the Mac, ctrl-shift-a on Omarchy; the tab bar's Fleet button),
// or full width as a tab. A card shows what the agent is doing now (read from its screen),
// how long it has been in that state, and jumps to it on click. "Needs you" cards are red,
// first, and can take a short reply; finished agents' tabs can be closed after a confirm.
// Nothing is sent to an agent and nothing is closed without a click from Kyle.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, spaces, panes, shared, theme, run, hc, openOverlay, checking, layout, props, nextCommand } from "herdr";

const MIN_CARD = 280; // narrowest card before the grid drops a column
const GAP = 8;
const PAD = 10;
const READ_EVERY = 4000; // ms between screen reads of the shown agents
const RANK = { blocked: 4, working: 3, done: 2, idle: 1 };
const LABEL = { blocked: "Needs you", working: "Working", done: "Done", idle: "Idle" };

// Roles from the agent's name: b-wrapper-core is a builder, and so on.
const ROLES = [["orch", "orchestrator"], ["arch-", "architect"], ["sec-", "security"], ["qa-", "QA"], ["r-", "reviewer"], ["b-", "builder"]];
const roleOf = (name) => (ROLES.find(([p]) => (name ?? "").toLowerCase().startsWith(p)) ?? [])[1] ?? null;

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const tabFor = (id) => { for (const s of spaces()) { const t = s.tabs.find((t) => t.id === id); if (t) return t; } return null; };

// The same name the sidebar card shows: a pane name, a named tab (sole pane), the agent's title, its tab.
function nameOf(a) {
  if (a.pane_name) return a.pane_name;
  const tab = tabFor(a.tab);
  if (tab?.named && tab.panes === 1 && tab.name) return tab.name;
  const live = clean(a.title);
  if (live && !/^[~/]/.test(live) && !live.includes("@") && live !== a.program?.name) return live;
  return (/^\d+$/.test(a.tab_name ?? "") ? "" : a.tab_name) || a.program?.name || a.address;
}

// What an agent is doing, from the bottom of its screen: a held command or warning ("⚠ …"),
// else its latest message ("● …", "⏺ …", "• …"; a wrapped one by its first line), else its
// latest tool line ("Ran 2 commands: …"). The spinner line ("✶ Ionizing… (5m 1s)") only
// says it is live: its word is decoration. The input box, status bars, rules, buttons and
// "⎿" result lines are skipped.
const CHROME = /^[\s─━═│╭╮╰╯┌┐└┘├┤┬┴┼█░▏▕]*$/;
const SPINNER = /^[✻✳✶✢✽✺·*⠁-⣿◐◓◑◒]\s+\S+(?:…|\.\.\.)(?:\s|$)|^[•◦]\s+Working\b/u;
const tidy = (l) => l.replace(/^[⏺•●⚠]\s*/, "").replace(/\s+[●◌○]$/, "").replace(/^Ran (\d+ commands?) · last: /, "Ran $1: ");
function activityOf(screen) {
  const lines = (screen ?? "").split("\n").map((l) => l.replace(/\s+$/, ""));
  // The prompt sits between two rules near the bottom; stop above the first of them.
  let end = lines.length;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 30); i--) {
    if (/^\s*[❯›>]/.test(lines[i]) && i > 0 && /^[─━]{8,}/.test(lines[i - 1].trim())) { end = i - 1; break; }
  }
  let live = false, fallback = null;
  for (let i = end - 1; i >= 0 && i >= end - 40; i--) {
    const l = lines[i].trim();
    if (!l || CHROME.test(l) || /^[│╭╰⏵⎿]/.test(l) || /^\[ .+ \]/.test(l) || /^Tip:/.test(l)) continue;
    if (SPINNER.test(l)) { live = true; continue; }
    if (/^⚠/.test(l) || /^[⏺•●]\s/.test(l)) return { text: tidy(l), live };
    fallback ??= tidy(l);
  }
  return fallback ? { text: fallback, live } : null;
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d`;
}

export default class Fleet extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.width = 360;
    this.all = false; // every project, not just the shown one
    this.hideDone = false;
    this.cursor = 0; // keyboard selection, an index into the shown cards
    this.activity = {}; // address -> { text, live }
    this.replies = {}; // address -> InputState for a blocked agent's reply
    this.sent = {}; // address -> when a reply went
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}") || {}; } catch { this.changed = {}; }
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { this.command(await nextCommand(), cx); cx.notify(); } });
    cx.timer.every(READ_EVERY, (cx) => this.read(cx));
    cx.timer.every(30000, (cx) => cx.notify()); // keep the times in state current
    this.read(cx);
  }

  // Shown in the side panel, or as a pane of the shown tab.
  shown() {
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    if (panel && !panel.hidden && body?.active === "fleet") return true;
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
    return panes().some((p) => p.mod === "fleet" && p.tab === tab);
  }

  command(c, cx) {
    if (c === "focus") this.handle.focus();
  }

  // Note when each agent's status changes (done counts as idle once looked at, as in the sidebar).
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      // First sight: the tab's last change is the best guess of when this state began.
      const seed = this.changed[a.address] ? now : (tabFor(a.tab)?.changed_at ?? now);
      this.changed[a.address] = { s, at: seed };
      dirty = true;
    }
    const live = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!live.has(k) && now - c.at > 7 * 86400000) { delete this.changed[k]; dirty = true; }
    if (dirty) localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  list() {
    const active = spaces().find((s) => s.active)?.id;
    const order = Object.fromEntries(spaces().map((s, i) => [s.id, i]));
    return agents()
      .filter((a) => this.all || a.space === active)
      .filter((a) => !this.hideDone || (a.status !== "done" && a.status !== "idle"))
      .sort((a, b) => (order[a.space] ?? 0) - (order[b.space] ?? 0) || (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0)
        || (this.changed[b.address]?.at ?? 0) - (this.changed[a.address]?.at ?? 0));
  }

  // Read the shown agents' screens, a few at a time, only while Fleet is on screen.
  read(cx) {
    if (this.reading || !this.shown()) return;
    const list = this.list().slice(0, 24);
    if (!list.length) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      for (let i = 0; i < list.length; i += 6) {
        await Promise.all(list.slice(i, i + 6).map(async (a) => {
          const r = await hc(["read", a.address]).catch(() => null);
          const act = r?.code === 0 || r?.stdout ? activityOf(r.stdout) : null;
          if (act) this.activity[a.address] = act;
        }));
      }
      this.reading = false;
      cx.notify();
    });
  }

  go(a) {
    if (a.pane) run("pane.focus", { pane: a.pane });
    else run("agent.focus", { terminal: a.address });
  }

  reply(a, cx) {
    const input = this.replies[a.address];
    const text = input?.value().trim();
    if (!text) return;
    input.set_value("");
    this.sent[a.address] = Date.now();
    cx.spawn(async (cx) => {
      const r = await hc(["send", a.address, text]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r?.code) this.sent[a.address] = -1;
      cx.notify();
    });
  }

  closeTab(a) {
    const tab = tabFor(a.tab);
    openOverlay({
      mod: "confirm", kind: "dialog",
      props: {
        title: `Close "${tab?.name ?? a.tab_name}"?`,
        detail: `Ends ${nameOf(a)}${(tab?.panes ?? 1) > 1 ? ` and the other ${tab.panes - 1} pane(s) in that tab` : ""}.`,
        command: { name: "tab.close", args: { id: a.tab } },
      },
    });
  }

  key(e, cx, list) {
    const cols = this.cols();
    const k = e.key;
    const move = { left: -1, h: -1, right: 1, l: 1, up: -cols, k: -cols, down: cols, j: cols }[k];
    if (move !== undefined) this.cursor = Math.max(0, Math.min(list.length - 1, this.cursor + move));
    else if (k === "enter" && list[this.cursor]) this.go(list[this.cursor]);
    else if (k === "a") this.all = !this.all;
    else if (k === "d") this.hideDone = !this.hideDone;
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  cols() {
    return Math.max(1, Math.floor((this.width - PAD * 2 + GAP) / (MIN_CARD + GAP)));
  }

  chip(id, label, on, t, click) {
    return h_flex().id(id).h(22).px(8).flex_none().items_center().rounded(6).text_size(11).cursor_pointer()
      .border(1).border_color(on ? t.accent : t.border).bg(on ? t.accent + "22" : "#00000000")
      .text_color(on ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { click(); cx.notify(); }).child(label);
  }

  card(a, i, w, t, info, now) {
    const blocked = a.status === "blocked";
    const brand = info[a.space]?.color;
    const tint = /^#[0-9a-f]{6}$/i.test(brand ?? "") ? brand : t.accent.slice(0, 7);
    const edge = blocked ? t.blocked : a.status === "working" ? tint : tint + "4d";
    const name = nameOf(a);
    const role = roleOf(name) ?? roleOf(a.tab_name);
    const act = this.activity[a.address];
    const doing = act?.text ?? clean(a.title) ?? "";
    const since = this.changed[a.address]?.at;
    const pane = panes().find((p) => p.pane === a.pane);
    const folder = (pane?.cwd ?? "").replace(/\/+$/, "").split("/").pop();
    const compact = w < 320;
    const p = a.program;
    const pic = !p?.icon ? null : p.tint ? svg(p.icon).size(13).flex_none().text_color(t.foreground) : image(p.icon).size(13).flex_none();
    const selected = i === this.cursor && this.focusedNow;

    const status = blocked
      ? h_flex().h(18).px(6).flex_none().items_center().rounded(4).bg(t.blocked).text_size(10).font_bold().text_color(t.background).child("NEEDS YOU")
      : h_flex().flex_none().gap(5).items_center().text_size(10.5).text_color(a.status === "working" ? t.working : a.status === "done" ? t.done : t.dim)
        .when(a.status === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.working).spin(900)))
        .when(a.status === "done", (el) => el.child(div().size(6).rounded(3).bg(t.done)))
        .child(LABEL[a.status] ?? a.status);

    const card = v_flex().id(`fleet-${a.address}`).w(w).flex_none().p(compact ? 8 : 10).gap(compact ? 4 : 6).rounded(8)
      .border(blocked ? 2 : 1).border_color(selected ? t.foreground : edge)
      .bg(blocked ? t.blocked + "1f" : t.surface ?? t.background).cursor_pointer()
      .hover((s) => s.bg(blocked ? t.blocked + "2e" : tint + "14"))
      .tooltip(`${p?.name ?? "Agent"} · ${name}\n${doing}\nClick to go there`)
      .on_click((_e, cx) => { cx.stop_propagation(); this.go(a); })
      // Row 1: what it is and where it stands.
      .child(h_flex().h(18).gap(6).items_center().min_w(0)
        .when(Boolean(pic), (el) => el.child(pic))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(name))
        .when(Boolean(since), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(duration(now - since))))
        .child(status))
      // Row 2: what it is doing now.
      .child(h_flex().h(16).gap(5).items_center().min_w(0)
        .when(Boolean(act?.live), (el) => el.child(div().size(5).flex_none().rounded(3).bg(t.working)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(doing ? t.muted : t.dim).child(doing || "…")))
      // Row 3 (wider cards): role, tab and folder.
      .when(!compact, (el) => el.child(h_flex().h(14).gap(6).items_center().min_w(0).text_size(10.5).text_color(t.dim)
        .when(Boolean(role), (el) => el.child(h_flex().h(14).px(5).flex_none().items_center().rounded(3).border(1).border_color(tint + "66").text_color(t.muted).child(role)))
        .child(div().flex_none().max_w(w * 0.4).truncate().child(a.tab_name))
        .when(Boolean(folder), (el) => el.child(div().flex_1().min_w(0).truncate().child(`· ${folder}${pane?.branch && pane.branch !== "main" ? ` (${pane.branch})` : ""}`)))));

    if (blocked) {
      const input = (this.replies[a.address] ??= (() => {
        const s = InputState.new({ value: "", placeholder: "Reply…" });
        s.on("submit", (_e, cx) => this.reply(a, cx));
        return s;
      })());
      const sent = this.sent[a.address];
      return card.child(h_flex().gap(6).items_center()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => cx.stop_propagation())
        .child(Input.new(input).flex_1().min_w(0).h(26).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).text_size(12).text_color(t.foreground))
        .child(h_flex().id(`send-${a.address}`).h(26).px(10).flex_none().items_center().rounded(6).bg(t.blocked).text_size(11.5).font_medium()
          .text_color(t.background).cursor_pointer().hover((s) => s.opacity(0.88))
          .on_click((_e, cx) => { cx.stop_propagation(); this.reply(a, cx); }).child("Send")))
        .when(Boolean(sent), (el) => el.child(div().text_size(10.5).text_color(sent < 0 ? t.blocked : t.dim)
          .child(sent < 0 ? "Couldn't send; open the agent to answer" : "Sent")));
    }
    if (a.status === "done" || a.status === "idle") {
      card.child(h_flex().justify_end()
        .child(h_flex().id(`close-${a.address}`).h(20).px(7).items_center().rounded(5).text_size(10.5).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground).bg(t.hover))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.closeTab(a); }).child("Close tab…")));
    }
    return card;
  }

  render(cx) {
    const t = theme();
    const now = Date.now();
    this.track(agents(), now);
    const list = this.list();
    this.cursor = Math.min(this.cursor, Math.max(0, list.length - 1));
    this.focusedNow = this.handle.is_focused?.() ?? false;
    const info = shared("brand.info") ?? {};
    const cols = this.cols();
    const w = Math.floor((this.width - PAD * 2 - GAP * (cols - 1)) / cols);
    const need = list.filter((a) => a.status === "blocked");

    // Cards in rows of `cols`, grouped by project when every project shows.
    const body = [];
    let i = 0;
    const groups = this.all ? spaces().map((s) => [s, list.filter((a) => a.space === s.id)]).filter(([, l]) => l.length) : [[null, list]];
    for (const [space, items] of groups) {
      if (space) {
        const b = info[space.id];
        body.push(h_flex().h(24).gap(7).items_center().text_size(11.5).font_semibold().text_color(t.muted)
          .when(Boolean(b?.logo), (el) => el.child(image(b.logo).size(16).rounded(4).flex_none()))
          .child(div().truncate().child(space.name)).child(div().text_color(t.dim).font_normal().child(String(items.length))));
      }
      for (let r = 0; r < items.length; r += cols) {
        body.push(h_flex().gap(GAP).items_start().children(items.slice(r, r + cols).map((a) => this.card(a, i++, w, t, info, now))));
      }
    }

    return v_flex().id("fleet").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border)
      .text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => this.key(e, cx, list))
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 4) { this.width = size.width; cx.notify(); } })
      .child(h_flex().h(42).flex_none().px(14).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Fleet"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(`${list.length} agent${list.length === 1 ? "" : "s"}`))
        .child(this.chip("fleet-all", "All projects", this.all, t, () => { this.all = !this.all; }))
        .child(this.chip("fleet-done", "Hide done", this.hideDone, t, () => { this.hideDone = !this.hideDone; })))
      .when(need.length > 0, (el) => el.child(h_flex().id("fleet-need").h(30).flex_none().px(14).gap(8).items_center()
        .bg(t.blocked).text_color(t.background).text_size(12).font_semibold().cursor_pointer()
        .on_click((_e, cx) => { cx.stop_propagation(); this.go(need[0]); })
        .child(div().child("!"))
        .child(div().flex_1().truncate().child(need.length === 1 ? `${nameOf(need[0])} needs you` : `${need.length} agents need you`))
        .child(div().text_size(11).font_normal().child("Go →"))))
      .child(v_flex().id("fleet-cards").flex_1().min_h(0).overflow_y_scrollbar().p(PAD).gap(GAP).children(body)
        .when(list.length === 0, (el) => el.child(div().p(8).text_size(12).text_color(t.dim)
          .child(this.hideDone ? "No agents working or waiting" : this.all ? "No agents running" : "No agents in this project"))));
  }
}
