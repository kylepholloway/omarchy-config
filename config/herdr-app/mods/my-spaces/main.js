// Workspace spaces: stable colored avatars, worktrees under their checkout,
// grouped by machine when more than one is known. After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind. Agent state lives in the agents list, not here. Click to
// switch, right-click for its menu, drag to reorder.

import { View, div, svg, image } from "gpui-kit";
import { brandFor, logoPath, machineLabel, remoteFor, setHost } from "./brands.js";

// A remote machine's mark color as #rrggbb (REMOTES in brands.js), or null.
const remoteTint = (m, t) => { const c = remoteFor(m)?.color; const v = c?.startsWith("#") ? c : t[c]; return /^#[0-9a-f]{6}/i.test(v ?? "") ? v.slice(0, 7) : null; };
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { pickFolder, terminals, checking, spaces, machines, panes, agents, setAgentOrder, setWindowTitle, run, openOverlay, closeOverlay, knownAgents, props, exec, hc, theme, shared, setShared, watchFolder, window, layout } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// What a card says: a name someone gave it (its pane's, or its tab's when the agent is
// the tab's only pane, so a tab rename shows here too), else the agent's own title
// without its status glyph, else its tab.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const tabFor = (id) => { for (const s of spaces()) { const t = s.tabs.find((t) => t.id === id); if (t) return t; } return null; };
function cardLabel(a) {
  if (a.pane_name) return a.pane_name;
  const named = tabFor(a.tab);
  // A tab named only after its program ("Claude Code", from the "+" menu) says nothing; the title does.
  if (named?.named && named.panes === 1 && named.name && named.name !== a.program?.name) return named.name;
  const live = clean(a.title);
  const plain = !live || /^[~/]/.test(live) || live.includes("@") || live === a.program?.name || live.toLowerCase() === a.program?.key;
  const tab = /^\d+$/.test(a.tab_name ?? "") ? "" : a.tab_name;
  return plain ? (tab || a.program?.name || a.address) : live;
}

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// Most urgent first (needs you, done, working, idle), then the latest change.
function sortAgents(list, changed) {
  const at = (a) => changed[a.address]?.at ?? 0;
  return [...list].sort((a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0) || at(b) - at(a) || b.seq - a.seq);
}

// Sub-agents: terminals an agent started with `hc run` (here or on another machine, e.g.
// `hc run --on vm-ai`). Without a pane they aren't in agents(); they sit under their parent.
// A worker's done is its parent's news, so it counts as idle; an error counts as blocked.
const kidWord = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  return k.status === "error" ? "blocked" : k.status === "done" ? "idle" : (k.status ?? "idle");
};
// Live sub-agents of addr, depth first, each with its tree lines: one per level,
// "├" or "└" at its own level, "│" or "" for the ancestors' levels.
// A factory fleet's agents (docs/factory.md) start in tabs of their own, not as hc children,
// so they carry a factory.fleet label naming their lead instead; they nest the same way.
function subtree(all, addr, lead = []) {
  const kids = all.filter((k) => (k.parent === addr || k.labels?.["factory.fleet"] === addr) && k.state === "live");
  return kids.flatMap((k, i) => {
    const last = i === kids.length - 1;
    return [{ k, lines: [...lead, last ? "└" : "├"] }, ...subtree(all, k.address, [...lead, last ? "" : "│"])];
  });
}

// One level of tree line in front of a 22px worker row. Each level is 20px wide; its line runs
// at 12px, under the icon of the row above (cards and rows put their icon 12-13px in), and the
// rows' 4px gap is bridged by starting 4px higher.
function treeCell(line, color) {
  const cell = div().relative().w(20).h(22).flex_none();
  if (line === "│") return cell.child(div().absolute().left(12).top(-4).bottom(0).w(1).bg(color));
  if (line === "├") return cell.child(div().absolute().left(12).top(-4).bottom(0).w(1).bg(color))
    .child(div().absolute().left(12).top(10).w(8).h(1).bg(color));
  if (line === "└") return cell.child(div().absolute().left(12).top(-4).w(8).h(15)
    .border_l(1).border_b(1).rounded_bl(5).border_color(color));
  return cell;
}
// The machine a terminal runs on, from its address ("vm-ai/t3"), or null for this computer.
const machineOf = (addr) => (addr?.includes("/") ? addr.split("/")[0] : null);

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The project's agents at a glance, right of its name: "! 1  ● 2  ◌ 1  ○ 3".
function counts(list, t) {
  const by = (s) => list.filter((a) => a.status === s).length;
  const item = (s, mark) => h_flex().flex_none().gap(3).items_center().text_size(11).text_color(t[s] ?? t.dim).child(mark).child(String(by(s)));
  return h_flex().flex_none().gap(7).items_center()
    .when(by("blocked") > 0, (el) => el.child(item("blocked", div().font_bold().child("!"))))
    .when(by("done") > 0, (el) => el.child(item("done", div().size(6).rounded(3).bg(t.done))))
    .when(by("working") > 0, (el) => el.child(item("working", svg("mods/workspace-chrome/spinner.svg").size(10).text_color(t.working).spin(900))))
    .when(by("idle") > 0, (el) => el.child(item("idle", div().size(6).rounded(3).border(1).border_color(t.idle ?? t.dim))));
}

// Native animation only: a spinning ring while working, a dot when done, ! when blocked.
// `ink`: on the selected card's solid fill every mark takes the text color, so it reads on any brand.
function cardStatus(a, t, ink) {
  if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(10).flex_none().text_color(ink ?? t.working).spin(900);
  if (a.status === "blocked") return div().flex_none().text_size(10).font_bold().text_color(ink ?? t.blocked).child("!");
  if (a.status === "done") return div().size(6).flex_none().rounded(3).bg(ink ?? t.done);
  return div().size(6).flex_none().rounded(3).border(1).border_color(ink ?? t.idle ?? t.dim);
}

// Near-black or white, whichever reads better on a #rrggbb fill (WCAG relative luminance).
function inkOn(hex) {
  const lin = (i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return (1.05) / (L + 0.05) >= (L + 0.05) / 0.05 ? "#ffffff" : "#14111c";
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

export default class Spaces extends View {
  init(_props, cx) {
    // Opened as a project's "+" popup: just that menu (see addMenu).
    const addFor = props()?.addFor;
    if (addFor) { this.addFor = addFor; this.initAdd(cx); return; }
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    this.here = "This computer"; // this computer's name in the sidebar (MACHINES in brands.js)
    exec("hostname", ["-s"]).then((r) => { setHost(r.stdout?.trim()); const n = machineLabel(r.stdout?.trim()); if (n) this.here = n; cx.notify(); }).catch(() => {});
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // terminals() changing (a worker starting, stopping or changing status) doesn't redraw the
    // sidebar by itself; look every 2s and redraw only when the workers changed.
    cx.timer.every(2000, (cx) => {
      const sig = JSON.stringify((terminals() ?? []).filter((k) => k.parent).map((k) => [k.address, k.parent, k.state, k.status, k.name]));
      if (sig !== this.workersSig) { this.workersSig = sig; cx.notify(); }
    });
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
    // When each agent last changed status, for the "4m" on its card (kept across restarts).
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}") || {}; } catch { this.changed = {}; }
    // The minutes on the cards: data, so a slow timer is enough.
    cx.timer.every(30000, (cx) => cx.notify());
    // Pane corners follow Omarchy's window rounding (Hyprland decoration:rounding), so the
    // corners toggle changes Herdr too. Checked gently; the layout is only written on a change.
    if (!checking()) {
      this.syncRounding(cx);
      cx.timer.every(20000, (cx) => this.syncRounding(cx));
    }
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repo.endsWith("/.git") ? base(repo.slice(0, -5)) : base(repo).replace(/\.git$/, "");
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // A new project on machine m (null: this computer). Here it asks for the folder first
  // (cancel makes nothing); another machine has no folder picker, so it starts in its home.
  newProject(m) {
    if (m) { run("space.new", { machine: m }); return; }
    pickFolder({ prompt: "Folder for the new project" })
      .then((folder) => { if (folder) run("space.new", { machine: "", folder }); })
      .catch(() => run("space.new", { machine: "" }));
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed) {
    const rows = this.ordered();
    const draw = (r) => (collapsed ? this.compact(r, t) : this.row(r, t));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      if (loading(null) && !rows.length) return [loadingRow(null)];
      this.activeAt = rows.findIndex(r => r.w.active);
      return rows.map(draw);
    }
    const machineNames = [null, ...remote];
    // Expanded, each machine is one card (its header, its spaces and their agents) outlined in
    // its color (REMOTES in brands.js) or the theme's border; the list then scrolls by card.
    return machineNames.flatMap((m, gi) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const look = remoteFor(m);
      const mc = remoteTint(m, t);
      const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none().when(Boolean(mc), el => el.text_color(mc));
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.dim);
      const head = h_flex().id(`machine-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : this.here))
        .rounded(7).when(Boolean(mc), el => el.text_color(mc))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().when(Boolean(mc), el => el.font_semibold()).child(look?.label ?? m ?? this.here))
          .when(Boolean(look?.note), el => el.child(div().flex_none().text_color(t.dim).child(look.note)))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).size(20).flex_none().flex().items_center().justify_center().rounded(5)
            .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(`New project on ${m ?? this.here}`)
            .on_click((_e, cx) => { cx.stop_propagation(); this.newProject(m); })
            .child(svg("mods/workspace-chrome/plus.svg").size(12))))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => this.newProject(m))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? this.here}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) return [v_flex().id(`machine-card-${m ?? "local"}`).flex_none().when(gi > 0, el => el.mt(8)).p(4).rounded(12).border(1).border_color(mc ? mc + "66" : t.border).bg(t.raised.slice(0, 7) + "73").shadow_lg().child(head)];
      const cell = collapsed ? railCell : (el) => el;
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? mine.map(draw) : [loading(m) ? loadingRow(m) : cell(empty)])];
      const first = folded ? -1 : mine.findIndex(r => r.w.active);
      if (!collapsed) {
        if (first >= 0) this.activeAt = gi;
        return [v_flex().id(`machine-card-${m ?? "local"}`).flex_none().when(gi > 0, el => el.mt(8))
          .p(4).gap(2).rounded(12).border(1).border_color(mc ? mc + "66" : t.border)
          // Lifted off the sidebar: a faint fill from the theme's raised color, and a soft shadow.
          .bg(t.raised.slice(0, 7) + "73").shadow_lg()
          .children(items)];
      }
      if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
      before += items.length;
      return items;
    });
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const same = (a) => a.toLowerCase() === name.toLowerCase();
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  row({ w, i, g, tree }, t) {
    const on = w.active;
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    const brand = tree ? null : brandFor(w.name, place(w, panes()), w.machine);
    const inSpace = tree ? [] : agents().filter((a) => a.space === w.id);
    const nested = new Set(inSpace.flatMap((a) => subtree(this.terms ?? [], a.address).map((s) => s.k.address)));
    const mine = inSpace.filter((a) => !nested.has(a.address));
    const tabIds = new Set((w.tabs ?? []).map((c) => c.id));
    const agentPanes = new Set(mine.map((a) => a.pane));
    const shells = tree ? [] : panes().filter((p) => p.terminal && tabIds.has(p.tab) && !agentPanes.has(p.pane) && !p.program?.agent);
    const homeTab = (w.tabs ?? []).find((c) => panes().some((p) => p.tab === c.id && p.mod === "Home")) ?? (w.tabs ?? []).find((c) => c.name === "Home");
    const homeOn = Boolean(homeTab?.active && on);
    const tall = mine.length + shells.length > 0;
    // The project's color: its brand's primary, else its letter tile's. Alpha suffixes need #rrggbb.
    const tint = /^#[0-9a-f]{6}$/i.test(brand?.color ?? "") ? brand.color : /^#[0-9a-f]{6}$/i.test(fill ?? "") ? fill : t.accent.slice(0, 7);
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .when(!tall, (el) => el.h(rowHeight({ tree })))
      .when(tall, (el) => el.pt(6).pb(7).gap(6))
      .flex_none()
      .justify_center()
      .rounded(8)
      .border(1).border_color(on ? tint + "b3" : "#00000000")
      .when(on, (el) => el.bg(tint + "14"))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree && Boolean(brand?.logo), el => el.child(image(brand?.logo ? logoPath(brand) : "").size(18).flex_none().rounded(5)))
          .when(!tree && !brand?.logo, el => el.child(h_flex().size(18).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(10.5).font_bold().text_color("#ffffff").child([...w.name][0]?.toUpperCase() ?? "?")))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().text_color(t.foreground).child(w.name))
          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1())
          .when(mine.length > 0, (el) => el.child(counts(mine, t)))
          .when(Boolean(homeTab), (el) => el.child(div().id(`space-home-${w.id}`).size(20).flex_none().flex().items_center().justify_center().rounded(5)
            .text_color(homeOn ? t.foreground : t.dim).when(homeOn, (b) => b.bg(tint + "33")).hover((s) => s.bg(tint + "33").text_color(t.foreground)).tooltip(`${w.name} home`)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.select", { id: w.id }); run("tab.select", { id: homeTab.id }); })
            .child(svg("mods/my-spaces/home.svg").size(12))))
          .child(div().id(`space-add-${w.id}`).size(20).flex_none().flex().items_center().justify_center().rounded(5)
            .text_color(t.dim).hover((s) => s.bg(tint + "33").text_color(t.foreground)).tooltip(`New agent or terminal in ${w.name}`)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "my-spaces", kind: "popup", width: 230, height: 250, props: { addFor: w.id } }); cx.notify(); })
            .child(svg("mods/workspace-chrome/plus.svg").size(12))),
      )
      .when(mine.length + shells.length > 0, (el) => el.child(this.cards(mine, t, tint, shells, w)));
  }

  // The space's agents as little cards under its name: program icon, what it's on, status.
  // Click one to go to its pane; the press stays off the row, so it doesn't drag the space.
  cards(list, t, tint, shells = [], w = null) {
    const listed = this.listed ?? new Map();
    const kidsOf = (a) => subtree(this.terms ?? [], a.address);
    // An agent's place is its own status or its most urgent worker's (a worker's done is idle).
    const eff = (a) => {
      const words = [a.status, ...kidsOf(a).map(({ k }) => { const s = kidWord(k, listed); return s === "done" ? "idle" : s; })];
      return words.reduce((best, s) => ((RANK[s] ?? 0) > (RANK[best] ?? 0) ? s : best), a.status);
    };
    const sorted = sortAgents(list.map((a) => ({ ...a, status: eff(a), own: a.status })), this.changed);
    const now = Date.now();
    // A worker: indented under its lead, named, with the machine it runs on when that isn't
    // this computer. Click opens its pane when it has one, else peeks at its terminal.
    const sub = ({ k, lines }) => {
      const st = kidWord(k, listed);
      const where = machineOf(k.address);
      const p = k.program;
      // The agent's own icon (Claude Code, Codex, ...); a plain program gets the terminal glyph.
      const own = p?.icon && !/\/(program|shell)\.svg$/.test(p.icon);
      const pic = own ? (p.tint ? svg(p.icon).size(11).flex_none().text_color(t.muted) : image(p.icon).size(11).flex_none())
        : svg("mods/workspace-chrome/terminal.svg").size(11).flex_none().text_color(t.dim);
      const label = k.labels?.["factory.step"] || k.name || k.template || clean(k.title) || p?.name || k.address;
      return h_flex().w_full().children(lines.map((l) => treeCell(l, t.dim + "99")))
        .child(h_flex().id(`sub-${k.address}`).h(22).flex_1().min_w(0).px(7).gap(6).items_center().rounded(6)
        .border(1).border_color(st === "blocked" ? t.blocked : tint + "26")
        .text_size(11).text_color(st === "idle" ? t.dim : t.muted)
        .cursor_pointer().hover((s) => s.bg(tint + "1f").text_color(t.foreground))
        .tooltip(`${p?.name ?? "Worker"} · ${label}${where ? ` · on ${where}` : ""} · ${st}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address }); })
        .when(Boolean(pic), (el) => el.child(pic))
        .child(div().flex_1().min_w(0).truncate().child(label))
        // A fleet's lead running on another machine (the homelab): the same tag and map button.
        .when(Boolean(k.labels?.["factory.lead"]), (el) => el
          .child(div().flex_none().px(4).rounded(4).text_size(9).font_bold().bg(tint + "33").text_color(t.foreground).child("FLEET"))
          .child(div().id(`fleet-map-${k.address}`).flex_none().size(16).flex().items_center().justify_center().rounded(4)
            .tooltip("Open this fleet's map").hover((st) => st.bg(tint + "33"))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); run("tab.new", { name: `Map · ${label}`, mod: "factory", focus: true, props: { map: k.labels["factory.lead"] } }); })
            .child(svg("mods/factory/icons/flows.svg").size(11).text_color(t.muted))))
        .when(Boolean(where), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(where)))
        .when(Boolean(this.changed[k.address]), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(duration(now - this.changed[k.address].at))))
        .child(cardStatus({ status: st }, t, null)));
    };
    const fleetOf = (a) => (this.terms ?? []).find((k) => k.address === a.address)?.labels?.["factory.lead"];
    const card = (a) => {
      const p = a.program;
      const label = cardLabel(a);
      const fleet = fleetOf(a);
      const on = a.focused;
      const ink = on ? inkOn(tint) : null; // text on the solid brand fill
      const pic = !p?.icon ? null : p.tint ? svg(p.icon).size(12).flex_none().text_color(ink ?? t.foreground) : image(p.icon).size(12).flex_none();
      const blocked = a.status === "blocked";
      return h_flex().id(`card-${a.address}`).h(24).w_full().px(7).gap(6).items_center().rounded(6)
        .bg(on ? tint : "#00000000").border(1).border_color(blocked ? t.blocked : on ? tint : tint + "4d")
        .text_size(11.5).text_color(ink ?? (a.status === "idle" ? t.muted : t.foreground)).when(on, (el) => el.font_medium())
        .cursor_pointer().when(!on, (el) => el.hover((s) => s.bg(tint + "1f").text_color(t.foreground)))
        .tooltip(`${p?.name ?? "Agent"} · ${label} · ${a.status}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); run("pane.focus", { pane: a.pane }); })
        // Right-click is this agent's menu (rename, split, close its pane), never the project's.
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "pane", target: { pane: a.pane, terminal: a.address } } }); })
        .when(Boolean(pic), (el) => el.child(pic))
        .child(div().flex_1().min_w(0).truncate().child(label))
        // A fleet's lead: the tag, and its Map (the factory mod, as a tab).
        .when(Boolean(fleet), (el) => el
          .child(div().flex_none().px(4).rounded(4).text_size(9).font_bold().bg(ink ? ink + "33" : tint + "33").text_color(ink ?? t.foreground).child("FLEET"))
          .child(div().id(`fleet-map-${a.address}`).flex_none().size(16).flex().items_center().justify_center().rounded(4)
            .tooltip("Open this fleet's map").hover((s) => s.bg(ink ? ink + "33" : tint + "33"))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation(); run("tab.new", { name: `Map · ${label}`, mod: "factory", focus: true, props: { map: fleet } }); })
            .child(svg("mods/factory/icons/flows.svg").size(11).text_color(ink ?? t.muted))))
        .when(Boolean(this.changed[a.address]), (el) => el.child(div().flex_none().text_size(10.5).text_color(ink ? ink + "b3" : t.dim).child(duration(now - this.changed[a.address].at))))
        .child(cardStatus({ status: a.own ?? a.status }, t, ink));
    };
    // Segments like the old Agents panel: Needs you, Done, Working, Idle, each with its count.
    const SEGMENTS = [["blocked", "Needs you"], ["done", "Done"], ["working", "Working"], ["idle", "Idle"]];
    const known = new Set(SEGMENTS.map(([s]) => s));
    const of = (s) => sorted.filter((a) => (known.has(a.status) ? a.status : "idle") === s);
    // Plain terminals (no agent): a card each, named like a tab would be.
    const shellCard = (p) => {
      const tab = (w?.tabs ?? []).find((c) => c.id === p.tab);
      const label = p.name || (tab?.named && tab.panes === 1 ? tab.name : "") || (p.cwd ? base(p.cwd) || "/" : "") || clean(p.title) || "Terminal";
      const on = p.focused;
      const ink = on ? inkOn(tint) : null;
      return h_flex().id(`shell-${p.pane}`).h(24).w_full().px(7).gap(6).items_center().rounded(6)
        .bg(on ? tint : "#00000000").border(1).border_color(on ? tint : tint + "4d")
        .text_size(11.5).text_color(ink ?? t.muted).when(on, (el) => el.font_medium())
        .cursor_pointer().when(!on, (el) => el.hover((s) => s.bg(tint + "1f").text_color(t.foreground)))
        .tooltip(`Terminal · ${p.cwd ?? label}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_mouse_up("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); run("pane.focus", { pane: p.pane }); })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "pane", target: { pane: p.pane, terminal: p.terminal } } }); })
        .child(svg("mods/workspace-chrome/terminal.svg").size(12).flex_none().text_color(ink ?? t.dim))
        .child(div().flex_1().min_w(0).truncate().child(label));
    };
    const groups = SEGMENTS.filter(([s]) => of(s).length).map(([s, label]) => [label, s === "idle" ? t.dim : t[s] ?? t.dim, of(s).flatMap((a) => [card(a), ...kidsOf(a).map(sub)]), of(s).length]);
    if (shells.length) groups.push(["Terminals", t.dim, shells.map(shellCard), shells.length]);
    // The count is the segment's agents; their workers are rows under them, not counted.
    return v_flex().gap(4).children(groups.flatMap(([label, color, rows, count], i) => [
      h_flex().h(18).px(2).gap(5).items_center().when(i > 0, (el) => el.mt(4)).text_size(10.5).font_medium()
        .child(div().text_color(color).child(label))
        .child(div().text_color(t.dim).child(String(count))),
      ...rows,
    ]));
  }

  compact({ w, i }, t) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(26)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
      .child(div().absolute().right(5).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  syncRounding(cx) {
    cx.spawn(async () => {
      const r = await exec("hyprctl", ["getoption", "decoration:rounding", "-j"], { timeout: 5000 }).catch(() => null);
      let px;
      try { px = JSON.parse(r?.stdout ?? "").int; } catch { return; }
      if (typeof px !== "number" || shared("layout") !== "brands") return;
      const tree = JSON.parse(JSON.stringify(layout()));
      let changed = false;
      const walk = (n) => {
        const pane = n?.content?.pane;
        if (pane && pane.radius !== px) { pane.radius = px; changed = true; }
        for (const c of n?.children ?? []) walk(c);
      };
      walk(tree);
      if (changed) run("layout.set", { layout: tree });
    });
  }

  // Note when each agent's status changes; forget agents gone for a month.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status; // done -> idle on look isn't news
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    const live = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!live.has(k) && now - c.at > 30 * 86400000) { delete this.changed[k]; dirty = true; }
    if (dirty) localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  initAdd(cx) {
    const machine = spaces().find((s) => s.id === this.addFor)?.machine;
    this.agentChoices = (shared("new-menu.agents")?.[machine ?? ""] ?? []).filter((a) => a.installed);
    this.handle = cx.focus_handle();
    this.handle.focus();
    knownAgents({ on: machine }).then((list) => { this.agentChoices = list.filter((a) => a.installed); cx.notify(); }).catch(() => {});
  }

  // A project's "+": a terminal or an agent as a new tab in that project, in its folder.
  addMenu() {
    const t = theme();
    const s = spaces().find((x) => x.id === this.addFor);
    const folder = s?.folder;
    const row = (id, icon, name, args) => h_flex().id(id).h(31).px(9).gap(10).rounded(7).items_center().flex_none()
      .text_color(t.foreground).hover((st) => st.bg(t.selected))
      .on_click(() => { closeOverlay(props()?.overlay); run("space.select", { id: this.addFor }); run("tab.new", { space: this.addFor, folder, ...args }); })
      .child(icon).child(div().flex_1().truncate().child(name));
    const icon = (a) => a.tint ? svg(a.icon).size(14).text_color(t.foreground) : image(a.icon).size(14);
    return v_flex().w_full().bg(t.popover).p(5).text_size(12.8).id("add-menu").track_focus(this.handle)
      .child(div().px(9).pt(4).pb(4).text_size(11).text_color(t.dim).truncate().child(`New in ${s?.name ?? "project"}`))
      // A fleet (docs/factory.md): one Claude session that plans a piece of work with Kyle, then
      // leads it; the agents it starts nest under it.
      .child(row("add-work", svg("mods/factory/factory.svg").size(14).text_color(t.foreground), "New fleet", {
        name: "Fleet", argv: ["claude", "--permission-mode", "auto"],
        task: `Kyle wants a new fleet in the ${s?.name ?? "current"} project (Herdr space "${s?.name ?? ""}"). Use the dispatch skill: find the project file whose space is "${s?.name ?? ""}" (if none fits, say so and offer to write one), ask Kyle what he wants built, plan it with him, and start its lead once he approves.`,
      }))
      .child(div().h(1).mx(4).my(4).bg(t.border))
      .children(this.agentChoices.map((a) => row(`add-${a.key}`, icon(a), a.name, { argv: a.run })))
      .child(row("add-terminal", svg("icons/shell.svg").size(14), "Terminal", {}));
  }

  render() {
    if (this.addFor) return this.addMenu();
    const t = theme();
    const all = agents();
    this.terms = terminals() ?? [];
    this.listed = new Map(all.map((a) => [a.address, a.status]));
    this.track([...all, ...this.terms.filter((k) => k.parent && k.state === "live" && !this.listed.has(k.address))
      .map((k) => ({ address: k.address, status: kidWord(k, this.listed) }))], Date.now());
    // agent.next / agent.prev follow the cards: project order, then each project's card order.
    setAgentOrder(spaces().flatMap((p) => sortAgents(all.filter((a) => a.space === p.id), this.changed)).map((a) => a.address));
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    const ps = panes();
    // Each space's brand for other mods (project-home), which can't import brands.js.
    const info = Object.fromEntries(sp.map((p) => [p.id, brandFor(p.name, place(p, ps), p.machine)]).filter(([, b]) => b)
      .map(([id, b]) => [id, { name: b.name, logo: b.logo ? logoPath(b) : null, color: b.color ?? null }]));
    if (JSON.stringify(info) !== JSON.stringify(shared("brand.info") ?? {})) setShared("brand.info", info);
    // The OS window title names the project, for Omarchy's window switcher: "Archway · Herdr".
    const title = sp.find((p) => p.active)?.name;
    if (title && title !== this.title) { this.title = title; setWindowTitle(`${title} \u00b7 Herdr`); }
    const list = this.grouped(t, collapsed);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child("Projects"))
        .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.newProject(null)).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
        .children(list));
  }
}
