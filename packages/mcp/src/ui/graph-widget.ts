import { widgetPage } from "./page.js";

const CSS = String.raw`
:root { --edge: light-dark(#8a8983, #7c7b75); }
svg { display: block; width: 100%; height: auto; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 6px 0; color: var(--muted); }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; }
.edge { stroke: var(--edge); stroke-width: 1.2; }
.edge.on { stroke: var(--fg); stroke-width: 2; }
.node { cursor: pointer; outline: none; }
.node .dot { stroke: var(--bg); stroke-width: 2; }
.node text { fill: var(--fg); font-size: 11px; paint-order: stroke; stroke: var(--bg); stroke-width: 3px; }
.node.on .dot, .node:focus-visible .dot { stroke: var(--fg); }
.node.on text { font-weight: 700; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; overflow-wrap: anywhere; }
`;

// Validated categorical slots, light then dark; further document types share a neutral slot.
const SCRIPT = String.raw`
const PALETTE = [["#2a78d6", "#3987e5"], ["#eb6834", "#d95926"], ["#1baf7a", "#199e70"], ["#eda100", "#c98500"],
  ["#e87ba4", "#d55181"], ["#008300", "#008300"], ["#6250d6", "#9085e9"]];
const NEUTRAL = ["#8a8983", "#7c7b75"];
const SVG = "http://www.w3.org/2000/svg";
const W = 720, H = 440, RADIUS = 7;

function svg(tag, attrs, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const name in attrs) node.setAttribute(name, attrs[name]);
  node.append(...children);
  return node;
}
const titled = text => { const t = svg("title", {}); t.textContent = text; return t; };

// ponytail: O(n²) force layout per step, fine for a query's result; use a grid above ~500 nodes.
function layout(nodes, edges) {
  const n = nodes.length;
  const k = Math.sqrt((W * H) / Math.max(n, 1)) * 0.5;
  nodes.forEach((d, i) => {
    const angle = (2 * Math.PI * i) / n;
    d.x = W / 2 + W * 0.3 * Math.cos(angle);
    d.y = H / 2 + H * 0.35 * Math.sin(angle);
  });
  const index = new Map(nodes.map((d, i) => [d.id, i]));
  for (let step = 0, limit = W / 8; step < 300; step++, limit *= 0.985) {
    const fx = new Array(n).fill(0), fy = new Array(n).fill(0);
    const pull = (i, j, force) => {
      const dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      const f = force(dist) / dist;
      fx[i] += dx * f; fy[i] += dy * f; fx[j] -= dx * f; fy[j] -= dy * f;
    };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pull(i, j, d => (-k * k) / d);
    for (const e of edges) pull(index.get(e.source), index.get(e.target), d => (d * d) / k);
    nodes.forEach((d, i) => {
      // The pull toward the center keeps documents with no links from piling up at the edges.
      fx[i] += (W / 2 - 40 - d.x) * 0.5;
      fy[i] += (H / 2 - d.y) * 1.2;
      const len = Math.max(Math.hypot(fx[i], fy[i]), 1);
      const move = Math.min(len, limit);
      d.x = Math.min(W - 112, Math.max(16, d.x + (fx[i] / len) * move));
      d.y = Math.min(H - 16, Math.max(16, d.y + (fy[i] / len) * move));
    });
  }
}

// When a host passes neither structuredContent nor _meta, the text still names the documents.
function nodesFromText(value, found) {
  if (Array.isArray(value)) value.forEach(v => nodesFromText(v, found));
  else if (value && typeof value === "object") {
    if (typeof value.id === "string") found.set(value.id, { ...found.get(value.id), ...value });
    Object.values(value).forEach(v => nodesFromText(v, found));
  }
  return found;
}

function details(node, edges) {
  const list = el("dl");
  const add = (label, value) => { if (value) list.append(el("dt", { textContent: label }), el("dd", { textContent: value })); };
  add("ID", node.id);
  add("Title", node.title);
  add("Type", node.doc_type);
  add("Status", node.status);
  add("Initiative", node.initiative);
  add("Summary", node.summary);
  add("Tags", (node.tags || []).join(", "));
  add("Path", node.path);
  add("Links to", edges.filter(e => e.source === node.id).map(e => e.target + " (" + e.type + ")").join(", "));
  add("Linked from", edges.filter(e => e.target === node.id).map(e => e.source + " (" + e.type + ")").join(", "));
  return list;
}

function onToolResult(result) {
  const text = resultText(result);
  let parsed = null;
  try { parsed = result.isError ? null : JSON.parse(text); } catch { parsed = null; }
  // structuredContent first; the _meta key is the earlier channel, which Claude Code drops.
  const view = (result.structuredContent && result.structuredContent.graph_view) ||
    (result._meta && result._meta["docs-mcp/graph-view"]);
  const nodes = view ? view.nodes : [...nodesFromText(parsed, new Map()).values()];
  const edges = view ? view.edges : [];
  if (!nodes.length) {
    app.replaceChildren(el("pre", { textContent: text }));
    return;
  }
  layout(nodes, edges);
  const types = [...new Set(nodes.map(d => d.doc_type || "unknown"))].sort();
  const color = type => {
    const [light, dark] = PALETTE[types.indexOf(type)] || NEUTRAL;
    return "light-dark(" + light + ", " + dark + ")";
  };
  const byId = new Map(nodes.map(d => [d.id, d]));
  const panel = el("div", { className: "panel" }, el("span", { className: "muted", textContent: "Select a document to see its details." }));
  const drawnEdges = edges.map(e => {
    const a = byId.get(e.source), b = byId.get(e.target);
    const len = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1);
    const gap = RADIUS + 5;
    const line = svg("line", {
      class: "edge",
      x1: a.x, y1: a.y,
      x2: b.x - ((b.x - a.x) / len) * gap, y2: b.y - ((b.y - a.y) / len) * gap,
      "marker-end": "url(#arrow)",
    }, titled(e.source + " " + e.type + " " + e.target));
    return { edge: e, line };
  });
  const drawnNodes = nodes.map(d => {
    const label = svg("text", { x: RADIUS + 4, y: 4 });
    label.textContent = d.id.split("/").pop();
    const dot = svg("circle", { class: "dot", r: RADIUS, style: "fill:" + color(d.doc_type || "unknown") });
    const group = svg("g", {
      class: "node", transform: "translate(" + d.x + " " + d.y + ")",
      tabindex: 0, role: "button", "aria-label": d.id + (d.title ? ": " + d.title : ""),
    }, titled(d.title || d.id), svg("circle", { r: 14, fill: "transparent" }), dot, label);
    group.addEventListener("click", () => choose(d));
    group.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(d); } });
    return { d, group };
  });
  function choose(node) {
    for (const { d, group } of drawnNodes) group.classList.toggle("on", d === node);
    for (const { edge, line } of drawnEdges) line.classList.toggle("on", edge.source === node.id || edge.target === node.id);
    panel.replaceChildren(details(node, edges));
  }
  const arrow = svg("marker", { id: "arrow", viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" },
    svg("path", { d: "M0 0L8 4L0 8z", style: "fill: var(--edge)" }));
  const graph = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Graph of " + nodes.length + " documents" },
    svg("defs", {}, arrow), ...drawnEdges.map(x => x.line), ...drawnNodes.map(x => x.group));
  const legend = el("div", { className: "legend" }, ...types.map(t =>
    el("span", {}, el("span", { className: "swatch", style: "background:" + color(t) }), t)));
  const command = parsed && parsed.command ? parsed.command + ": " : "";
  const summary = command + nodes.length + " documents, " + edges.length + " links";
  const note = view ? "" : " The host passed no links with the result, so only the documents appear.";
  app.replaceChildren(el("strong", { textContent: summary }), el("span", { className: "muted", textContent: note }), legend, graph, panel);
}
`;

export const graphWidget = widgetPage("Document graph", CSS, SCRIPT);
