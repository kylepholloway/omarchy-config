// The canvas, used two ways: a flow's editor (flowLayout: its stations in a row, each an agent
// with its skills) and a run's live view (mapLayout: the flows the dispatcher chose, one lane
// each).

// A run: one piece of factory work drawn as a canvas. Its contracts sit in the first
// column; each lane is a row of stations, starting after the contracts and lanes it waits on.
// Connectors are real curves (PathBuilder, the way Agenttrail draws its map): solid along a
// lane, lit up to where it is; dashed from a contract or a lane to what waits on it. The live
// station glows with its agent's logo. Drag to pan, Cmd or Ctrl + scroll to zoom, Fit to see it all.

import { div, svg, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";

const CW = 196, CH = 84, GX = 64, GY = 30, PAD = 40, HEAD = 26; // world units, times the zoom on screen
const MIN_Z = 0.35, MAX_Z = 1.6;
const LBL = 24; // a lane's label line, above its stations

// A ruling or debug step isn't a station of the flow: the lead calls one in when a lane is stuck.
// It's drawn as a detour below the lane, branching off the step it's about.
const DETOUR = new Set(["ruling", "debug"]);
const mainSteps = (l) => l.steps.map((s, j) => ({ s, j })).filter(({ s }) => !DETOUR.has(s.id));

// Where every node goes: contracts in column 0, each lane after what it waits on.
export function mapLayout(w) {
  const nodes = [], edges = [];
  const cols = w.contracts.length ? 1 : 0;
  const ends = {}; // lane id -> its last column
  const lanes = [...w.lanes];
  const placed = new Set();
  const byId = Object.fromEntries(lanes.map((l) => [l.id, l]));
  const start = (l) => Math.max(cols, ...(l.after ?? []).filter((d) => byId[d]).map((d) => ends[d] + 1));
  let guard = 0;
  while (placed.size < lanes.length && guard++ < 50) {
    for (const l of lanes) {
      if (placed.has(l.id) || (l.after ?? []).some((d) => byId[d] && !placed.has(d))) continue;
      const s0 = start(l);
      ends[l.id] = s0 + mainSteps(l).length - 1;
      placed.add(l.id);
      l._start = s0;
    }
  }
  // Each lane gets a row; one with detours gets a second row under it for them.
  let yAt = PAD + HEAD;
  const laneRows = lanes.map((l) => {
    const y = yAt;
    yAt += LBL + (CH + GY) * (l.steps.some((s) => DETOUR.has(s.id)) ? 2 : 1);
    return { l, y: y + LBL };
  });
  const bodyH = Math.max(CH + GY, yAt - PAD - HEAD);
  // Contracts, spread down the first column.
  w.contracts.forEach((c, i) => {
    const y = PAD + HEAD + (i + 0.5) * (bodyH / Math.max(1, w.contracts.length)) - CH / 2;
    nodes.push({ kind: "contract", id: `c:${c.id}`, x: PAD, y, c });
  });
  const lastId = (l) => { const m = mainSteps(l); return `s:${l.id}:${m.length ? m[m.length - 1].j : 0}`; };
  for (const { l, y } of laneRows) {
    const main = mainSteps(l);
    nodes.push({ kind: "lane", id: `l:${l.id}`, x: PAD + l._start * (CW + GX), y: y - LBL, w: Math.max(1, main.length) * (CW + GX) - GX, h: LBL - 6, l });
    main.forEach(({ s, j }, k) => {
      nodes.push({ kind: "station", id: `s:${l.id}:${j}`, x: PAD + (l._start + k) * (CW + GX), y, s, l, j });
      if (k) edges.push({ from: `s:${l.id}:${main[k - 1].j}`, to: `s:${l.id}:${j}`, kind: ["approved", "skipped"].includes(main[k - 1].s.status) ? "lit" : "line" });
    });
    // Detours branch off the step that stopped the lane (blocked or sent back), else the last one reached.
    const stuck = [...main].reverse().find(({ s }) => ["blocked", "changes"].includes(s.status))
      ?? [...main].reverse().find(({ s }) => s.status !== "waiting" && s.status !== "skipped") ?? main[0];
    const k0 = stuck ? main.indexOf(stuck) : 0;
    l.steps.forEach((s, j) => {
      if (!DETOUR.has(s.id)) return;
      const k = l.steps.slice(0, j).filter((x) => DETOUR.has(x.id)).length;
      nodes.push({ kind: "station", id: `s:${l.id}:${j}`, x: PAD + (l._start + k0 + 1 + k) * (CW + GX), y: y + CH + GY, s, l, j });
      edges.push({ from: k ? `s:${l.id}:${l.steps.findLastIndex((x, i) => i < j && DETOUR.has(x.id))}` : `s:${l.id}:${stuck?.j ?? 0}`, to: `s:${l.id}:${j}`, kind: "detour" });
    });
    for (const d of l.after ?? []) {
      if (w.contracts.some((c) => c.id === d)) edges.push({ from: `c:${d}`, to: `s:${l.id}:0`, kind: "contract" });
      else if (byId[d]) edges.push({ from: lastId(byId[d]), to: `s:${l.id}:${main[0]?.j ?? 0}`, kind: "lane" });
    }
  }
  const at = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const width = Math.max(...nodes.map((n) => n.x + (n.w ?? CW)), 400) + PAD;
  const height = Math.max(...nodes.map((n) => n.y + CH), 200) + PAD;
  return { nodes, edges: edges.filter((e) => at[e.from] && at[e.to]), at, width, height, cw: CW, ch: CH };
}

// A flow: its stations left to right, then an "add a station" node.
export const FCW = 210, FCH = 132;
export function flowLayout(steps, withAdd) {
  const nodes = steps.map((s, j) => ({ kind: "flow", id: `f:${j}`, x: PAD + j * (FCW + GX), y: PAD + HEAD, s, j }));
  if (withAdd) nodes.push({ kind: "add", id: "f:add", x: PAD + steps.length * (FCW + GX), y: PAD + HEAD + (FCH - 64) / 2, h: 64 });
  const edges = nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id, kind: n.kind === "add" ? "line" : "lit" }));
  const at = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return { nodes, edges, at, width: PAD * 2 + nodes.length * (FCW + GX), height: PAD * 2 + HEAD + FCH, cw: FCW, ch: FCH };
}

export function fitMap(v, geo) {
  if (!v.mapSize || !geo) return;
  const z = Math.max(MIN_Z, Math.min(1.15, (v.mapSize.width - 40) / geo.width, (v.mapSize.height - 40) / geo.height));
  v.zoom = z;
  v.pan = { x: (v.mapSize.width - geo.width * z) / 2, y: (v.mapSize.height - geo.height * z) / 2 };
}

function zoomBy(v, factor, origin) {
  const o = origin ?? { x: v.mapSize.width / 2, y: v.mapSize.height / 2 };
  const next = Math.max(MIN_Z, Math.min(MAX_Z, v.zoom * factor));
  const wx = (o.x - v.pan.x) / v.zoom, wy = (o.y - v.pan.y) / v.zoom;
  v.zoom = next;
  v.pan = { x: o.x - wx * next, y: o.y - wy * next };
}

function edgeLayer(t, v, geo, color) {
  const z = v.zoom;
  const style = { line: [1.5, null, t.border], lit: [2, null, color], contract: [1.5, [5, 6], t.accent + "aa"], lane: [2, [8, 6], t.ansi3 + "aa"], detour: [1.5, [4, 5], (t.blocked ?? t.ansi1) + "cc"] };
  const layers = geo.edges.map((e) => {
    const a = geo.at[e.from], b = geo.at[e.to];
    const ah = a.h ?? geo.ch, bh = b.h ?? geo.ch;
    const x1 = (a.x + geo.cw) * z, y1 = (a.y + ah / 2) * z, x2 = b.x * z, y2 = (b.y + bh / 2) * z;
    const bend = Math.max(24, (x2 - x1) / 2);
    const [width, dash, c] = style[e.kind];
    let p = PathBuilder.stroke(width * Math.max(0.7, z));
    if (dash) p = p.dash_array(dash.map((d) => d * z));
    p = p.move_to(x1, y1).cubic_bezier_to(x2, y2, x1 + bend, y1, x2 - bend, y2).build();
    const s = 6 * z;
    const head = PathBuilder.fill().add_polygon([[x2 - s, y2 - s / 1.6], [x2, y2], [x2 - s, y2 + s / 1.6]], true).build();
    return [{ p, c }, { p: head, c }];
  }).flat();
  return layers.map(({ p, c }) => window.paint_path(p, c).absolute().left(v.pan.x).top(v.pan.y).w(geo.width * z).h(geo.height * z));
}

function dots(t, v) {
  const { width, height } = v.mapSize;
  const key = `${width}x${height}`;
  if (v.dotCache?.key !== key) {
    let p = PathBuilder.stroke(1.5).dash_array([1.5, 20.5]);
    for (let y = 1; y < height; y += 22) p = p.move_to(0, y).line_to(width, y);
    v.dotCache = { key, p: p.build() };
  }
  return window.paint_path(v.dotCache.p, t.border + "88").absolute().left(0).top(0).size_full();
}

function nodeEl(t, v, n, ctx, geo) {
  const z = v.zoom;
  const box = div().id(n.id).absolute().left(v.pan.x + n.x * z).top(v.pan.y + n.y * z).w((n.w ?? geo.cw) * z).h((n.h ?? geo.ch) * z).rounded(10 * z).overflow_hidden();
  if (ctx.node) { const el = ctx.node(n, z, box); if (el) return el; }
  const tx = (size) => size * z;
  if (n.kind === "contract") {
    const c = n.c;
    return box.border(1).border_color(c.fixed ? t.ansi2 + "aa" : t.accent + "88").bg(t.chrome).px(tx(12)).py(tx(9))
      .child(v_flex().gap(tx(3))
        .child(div().text_size(tx(9.5)).text_color(t.dim).font_family("monospace").child("CONTRACT"))
        .child(div().truncate().text_size(tx(13)).font_semibold().text_color(t.foreground).child(c.title))
        .child(div().text_size(tx(10.5)).text_color(c.fixed ? t.ansi2 : t.muted).child(c.fixed ? "✓ fixed" : `owner: ${c.owner ?? "?"} · not written yet`)));
  }
  if (n.kind === "lane") {
    // The lane at a glance: its title, flow and round, then where it stands (the factory's next step).
    const l = n.l, next = l.next ?? "";
    const tone = /^merged/.test(next) ? t.ansi2 : /blocked|stuck|changes|stopped|fix-round/.test(next) ? (t.blocked ?? t.ansi1)
      : /^queued|after approval|^waiting/.test(next) || l.planned ? t.dim : (t.working ?? t.ansi3);
    return box.rounded(0).overflow_hidden().tooltip(`${l.title}\n${next}`)
      .child(h_flex().size_full().gap(tx(8)).items_center()
        .child(div().flex_none().size(tx(7)).rounded(tx(4)).bg(tone))
        .child(div().flex_shrink_1().min_w(0).truncate().text_size(tx(11.5)).font_semibold().text_color(t.foreground).child(l.title))
        .child(div().flex_none().text_size(tx(10)).text_color(t.dim).font_family("monospace")
          .child([l.flow, l.round ? `round ${l.round}` : ""].filter(Boolean).join(" · ")))
        .child(div().flex_1().min_w(0).truncate().text_size(tx(10.5)).text_color(tone).child(l.planned ? "after approval" : next)));
  }
  const { s, l } = n;
  const color = ctx.tone(t, s.status);
  const live = s.status === "running" && s.agent;
  const done = !live && s.result;
  const lit = s.status !== "waiting" && s.status !== "skipped";
  if (s.status === "skipped") return box.border(1).border_color(t.border).bg(t.background).opacity(0.4).px(tx(12)).py(tx(9))
    .tooltip(`${s.id}: not run at this lane's size`)
    .child(v_flex().gap(tx(4)).child(div().text_size(tx(9.5)).font_family("monospace").text_color(t.dim).child(l.title.toUpperCase()))
      .child(h_flex().gap(tx(7)).items_center().child(svg(`mods/factory/icons/${s.role}.svg`).size(tx(15)).text_color(t.dim))
        .child(div().text_size(tx(13.5)).text_color(t.dim).child(s.id)))
      .child(div().text_size(tx(10.5)).text_color(t.dim).child("not at this size")));
  return box.border(live ? 2 : 1).border_color(live ? color : lit ? color + "aa" : t.border)
    .bg(live ? color + "26" : lit ? t.chrome : t.background).px(tx(12)).py(tx(9))
    .when(Boolean(l.planned), (el) => el.opacity(0.75))
    .when(Boolean(live || done), (el) => el.cursor_pointer().hover((st) => st.border_color(color)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); ctx.openStep(s); })
    .tooltip(`${l.title} · ${s.role} on ${s.model === "claude" ? "Claude" : "Codex"} · ${s.status}${s.note ? `\n${s.note}` : ""}${live ? "\nClick to go to its agent" : done ? "\nClick to read its result" : ""}`)
    .child(v_flex().gap(tx(4))
      .child(h_flex().gap(tx(6)).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(tx(9.5)).text_color(t.dim).font_family("monospace").child(`${s.role}${s.round ? ` · round ${s.round}` : ""}`.toUpperCase()))
        .child(image(`icons/${s.model}.svg`).size(tx(12)).flex_none()))
      .child(h_flex().gap(tx(7)).items_center()
        .child(s.status === "running" ? svg("mods/workspace-chrome/spinner.svg").size(tx(15)).text_color(color).spin(900)
          : svg(`mods/factory/icons/${s.role}.svg`).size(tx(15)).text_color(lit ? color : t.muted))
        .child(div().flex_1().min_w(0).truncate().text_size(tx(13.5)).font_semibold().text_color(lit ? t.foreground : t.muted).child(s.id))
        .when(s.status === "approved", (el) => el.child(h_flex().size(tx(16)).rounded(tx(8)).bg(t.ansi2).items_center().justify_center()
          .text_size(tx(10)).font_bold().text_color(t.background).child("✓"))))
      .child(div().truncate().text_size(tx(10.5)).text_color(live ? color : t.dim).child(
        live ? "working now" : s.status === "approved" ? "approved" : s.status === "changes" ? "changes requested" : s.status === "blocked" ? "blocked" : l.planned ? "after approval" : "waiting")));
}

export function renderMap(t, v, w, ctx) {
  return renderCanvas(t, v, mapLayout(w), { ...ctx, key: w.id });
}

export function renderCanvas(t, v, geo, ctx) {
  if (!v.zoom || v.mapFor !== ctx.key) { v.mapFor = ctx.key; v.zoom = 1; v.pan = { x: 20, y: 20 }; v.fitted = false; }
  if (v.mapSize && !v.fitted) { fitMap(v, geo); v.fitted = true; }
  const color = ctx.color;
  const tool = (id, label, action) => h_flex().id(id).h(28).min_w(28).px(8).items_center().justify_center().rounded(6).cursor_pointer()
    .text_size(12).text_color(t.foreground).hover((st) => st.bg(t.hover))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { action(); cx.notify(); }).child(label);
  return div().id("map-canvas").relative().flex_1().min_h(0).overflow_hidden().bg(t.background)
    .on_size_change((size, cx) => { const was = v.mapSize; v.mapSize = size; if (!was) { v.fitted = false; } cx.notify(); })
    .when(Boolean(v.press), (el) => el.cursor_grabbing())
    .when(!v.press, (el) => el.cursor_grab())
    .on_mouse_down("left", (e, cx) => { v.press = { x: e.position.x, y: e.position.y, px: v.pan.x, py: v.pan.y }; cx.notify(); })
    .on_mouse_move((e, cx) => { if (!v.press) return; v.pan = { x: v.press.px + e.position.x - v.press.x, y: v.press.py + e.position.y - v.press.y }; cx.notify(); })
    .on_mouse_up("left", (_e, cx) => { v.press = null; cx.notify(); })
    .on_hover((hovered, cx) => { if (!hovered && v.press) { v.press = null; cx.notify(); } })
    .on_scroll_wheel((e, cx) => {
      if (!v.mapSize) return;
      if (e.modifiers.platform || e.modifiers.control) zoomBy(v, Math.exp(Math.max(-60, Math.min(60, e.delta.y)) * 0.004), e.local_position);
      else v.pan = { x: v.pan.x + e.delta.x, y: v.pan.y + e.delta.y };
      cx.notify();
    })
    .when(Boolean(v.mapSize), (el) => el.child(dots(t, v)).children(edgeLayer(t, v, geo, color)).children(geo.nodes.map((n) => nodeEl(t, v, n, ctx, geo))))
    .child(h_flex().absolute().left(14).top(14).gap(2).px(4).py(3).rounded(8).border(1).border_color(t.border).bg(t.chrome)
      .child(tool("map-out", "−", () => zoomBy(v, 0.85)))
      .child(div().w(46).text_size(11.5).text_color(t.muted).text_center().child(`${Math.round((v.zoom ?? 1) * 100)}%`))
      .child(tool("map-in", "+", () => zoomBy(v, 1.18)))
      .child(div().w(1).h(18).mx(3).bg(t.border))
      .child(tool("map-fit", "Fit", () => fitMap(v, geo))))
    .when(ctx.legend !== false, (el) => el.child(h_flex().absolute().right(14).top(14).gap(12).px(12).py(7).rounded(8).border(1).border_color(t.border).bg(t.chrome).text_size(11).text_color(t.muted)
      .child(h_flex().gap(5).items_center().child(div().w(18).h(2).bg(color)).child("done"))
      .child(h_flex().gap(5).items_center().child(div().w(18).h(2).bg(t.border)).child("to come"))
      .child(h_flex().gap(5).items_center().child(div().w(18).h(0).border_t(2).border_color(t.accent + "aa")).child("contract"))
      .child(h_flex().gap(5).items_center().child(div().w(18).h(0).border_t(2).border_color(t.ansi3 + "aa")).child("waits on lane"))))
    .children(ctx.overlay ? [ctx.overlay] : []);
}
