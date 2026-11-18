/* Force graph over the page data `wikiphant viz` builds (data.json). Node colours follow the
 * workspace's configured document types, so the page names no type of its own; wiki pages
 * are not a configured type and keep a fixed colour. Edge types are the graph builder's. */

const TYPE_PALETTE = [
  "#58a6ff",
  "#d2a8ff",
  "#3fb950",
  "#f0883e",
  "#db61a2",
  "#e3b341",
  "#79c0ff",
  "#ffa657",
  "#a5d6ff",
  "#7ee787",
];
const WIKI_COLOR = "#8b949e";

const EDGE_COLORS = {
  related: "#30363d",
  resolves: "#58a6ff",
  supersedes: "#f85149",
  refined_by: "#e3b341",
  sources: "#db61a2",
  blocked_by: "#ff7f50",
};
const edgeColor = t => EDGE_COLORS[t] || "#6e7681";

/* ── load & render ───────────────────────────────────────────── */
(async function () {
  const data = await (await fetch("data.json", { cache: "no-store" })).json();

  const nodes = data.nodes;
  const nodeIds = new Set(nodes.map(n => n.id));
  const edges = data.edges.filter(e => nodeIds.has(e.source) && nodeIds.has(e.target)).map(e => ({ ...e }));

  /* Configured types first, in config order; then any type the data holds that the config does not name. */
  const types = [
    ...data.types,
    ...new Set(nodes.map(n => n.doc_type).filter(t => t !== "wiki" && !data.types.includes(t))),
  ];
  const NODE_COLORS = Object.fromEntries(types.map((t, i) => [t, TYPE_PALETTE[i % TYPE_PALETTE.length]]));
  NODE_COLORS.wiki = WIKI_COLOR;

  /* populate filter dropdowns */
  /* Statuses in config order; one the config does not name sorts last. */
  const statusRank = st => {
    const i = data.statuses.indexOf(st);
    return i === -1 ? data.statuses.length : i;
  };
  const statuses = [...new Set(nodes.map(n => n.status).filter(Boolean))].sort(
    (a, b) => statusRank(a) - statusRank(b) || a.localeCompare(b),
  );
  const edgeTypes = [...new Set(edges.map(e => e.type))].sort();
  const initiatives = [...new Set(nodes.map(n => n.initiative).filter(Boolean))].sort();

  const statusSel = document.getElementById("status");
  statuses.forEach(s => {
    const o = document.createElement("option");
    o.value = s;
    o.textContent = s;
    statusSel.appendChild(o);
  });

  const edgeSel = document.getElementById("edgeType");
  edgeTypes.forEach(t => {
    const o = document.createElement("option");
    o.value = t;
    o.textContent = t;
    edgeSel.appendChild(o);
  });

  const typeSel = document.getElementById("docType");
  [...types, "wiki"]
    .filter(t => nodes.some(n => n.doc_type === t))
    .forEach(t => {
      const o = document.createElement("option");
      o.value = t;
      o.textContent = t;
      typeSel.appendChild(o);
    });

  const initiativeSelEl = document.getElementById("initiative");
  initiatives.forEach(i => {
    const o = document.createElement("option");
    o.value = i;
    o.textContent = i;
    initiativeSelEl.appendChild(o);
  });

  /* legend */
  const legendNodes = document.getElementById("legend-nodes");
  Object.entries(NODE_COLORS)
    .filter(([k]) => nodes.some(n => n.doc_type === k))
    .forEach(([k, c]) => {
      legendNodes.innerHTML += `<div class="legend-row"><div class="legend-dot" style="background:${c}"></div>${k}</div>`;
    });
  const legendEdges = document.getElementById("legend-edges");
  edgeTypes.forEach(k => {
    legendEdges.innerHTML += `<div class="legend-row"><div class="legend-line" style="background:${edgeColor(k)}"></div>${k}</div>`;
  });

  /* ── SVG setup ─────────────────────────────────────────────── */
  const svg = d3.select("#graph");
  // A background/hidden tab reports innerWidth 0 at load; a 0x0 viewBox renders
  // the whole graph invisibly, so fall back and re-measure on resize.
  const viewport = () => ({
    width: window.innerWidth || svg.node().clientWidth || 1280,
    height: window.innerHeight || svg.node().clientHeight || 720,
  });
  let { width, height } = viewport();
  svg.attr("viewBox", [0, 0, width, height]);

  const g = svg.append("g");

  /* zoom */
  const zoom = d3
    .zoom()
    .scaleExtent([0.1, 6])
    .on("zoom", e => g.attr("transform", e.transform));
  svg.call(zoom);

  /* arrow markers */
  const defs = svg.append("defs");
  edgeTypes.forEach(type => {
    const color = edgeColor(type);
    defs
      .append("marker")
      .attr("id", `arrow-${type}`)
      .attr("viewBox", "0 -5 10 10")
      .attr("refX", 20)
      .attr("refY", 0)
      .attr("markerWidth", 6)
      .attr("markerHeight", 6)
      .attr("orient", "auto")
      .append("path")
      .attr("d", "M0,-5L10,0L0,5")
      .attr("fill", color);
  });

  /* ── simulation ────────────────────────────────────────────── */
  const simulation = d3
    .forceSimulation(nodes)
    .force(
      "link",
      d3
        .forceLink(edges)
        .id(d => d.id)
        .distance(80),
    )
    .force("charge", d3.forceManyBody().strength(-200))
    .force("center", d3.forceCenter(width / 2, height / 2))
    .force("collision", d3.forceCollide(20));

  window.addEventListener("resize", () => {
    ({ width, height } = viewport());
    svg.attr("viewBox", [0, 0, width, height]);
    simulation
      .force("center", d3.forceCenter(width / 2, height / 2))
      .alpha(0.3)
      .restart();
  });

  /* edges */
  const linkG = g.append("g").attr("class", "links");
  const linkEls = linkG
    .selectAll("line")
    .data(edges)
    .join("line")
    .attr("stroke", d => edgeColor(d.type))
    .attr("stroke-width", 1.2)
    .attr("stroke-opacity", 0.6)
    .attr("marker-end", d => `url(#arrow-${d.type})`);

  /* nodes */
  const nodeG = g.append("g").attr("class", "nodes");
  const nodeEls = nodeG
    .selectAll("circle")
    .data(nodes)
    .join("circle")
    .attr("r", d => (d.doc_type === "wiki" ? 4 : 7))
    .attr("fill", d => NODE_COLORS[d.doc_type] || "#8b949e")
    .attr("stroke", "#0d1117")
    .attr("stroke-width", 1.5)
    .attr("cursor", "pointer")
    .call(drag(simulation));

  /* labels */
  const labelG = g.append("g").attr("class", "labels");
  const labelEls = labelG
    .selectAll("text")
    .data(nodes)
    .join("text")
    .text(d => d.id)
    .attr("font-size", 9)
    .attr("fill", "#8b949e")
    .attr("dx", 10)
    .attr("dy", 3)
    .attr("pointer-events", "none");

  /* tick */
  simulation.on("tick", () => {
    linkEls
      .attr("x1", d => d.source.x)
      .attr("y1", d => d.source.y)
      .attr("x2", d => d.target.x)
      .attr("y2", d => d.target.y);
    nodeEls.attr("cx", d => d.x).attr("cy", d => d.y);
    labelEls.attr("x", d => d.x).attr("y", d => d.y);
  });

  updateStats(nodes.length, edges.length);

  /* ── tooltip ───────────────────────────────────────────────── */
  const tooltip = document.getElementById("tooltip");
  nodeEls
    .on("mouseover", (event, d) => {
      document.getElementById("tip-title").textContent = `${d.id}: ${d.title}`;
      const parts = [d.doc_type];
      if (d.status) parts.push(d.status);
      if (d.initiative) parts.push(d.initiative);
      if (d.wiki_type) parts.push(d.wiki_type);
      if (d.intent) parts.push(d.intent);
      if (d.date) parts.push(d.date);
      document.getElementById("tip-meta").textContent = parts.join(" · ");
      const tagsEl = document.getElementById("tip-tags");
      tagsEl.innerHTML = (d.tags || []).map(t => `<span>${t}</span>`).join("");
      tooltip.style.display = "block";
      tooltip.style.left = event.clientX + 14 + "px";
      tooltip.style.top = event.clientY + 14 + "px";
    })
    .on("mousemove", event => {
      tooltip.style.left = event.clientX + 14 + "px";
      tooltip.style.top = event.clientY + 14 + "px";
    })
    .on("mouseout", () => {
      tooltip.style.display = "none";
    });

  /* ── click to highlight neighbours ─────────────────────────── */
  nodeEls.on("click", (event, d) => {
    event.stopPropagation();
    const neighbours = new Set();
    neighbours.add(d.id);
    edges.forEach(e => {
      const sid = typeof e.source === "object" ? e.source.id : e.source;
      const tid = typeof e.target === "object" ? e.target.id : e.target;
      if (sid === d.id) neighbours.add(tid);
      if (tid === d.id) neighbours.add(sid);
    });
    nodeEls.attr("opacity", n => (neighbours.has(n.id) ? 1 : 0.1));
    labelEls.attr("opacity", n => (neighbours.has(n.id) ? 1 : 0.05));
    linkEls.attr("stroke-opacity", e => {
      const sid = typeof e.source === "object" ? e.source.id : e.source;
      const tid = typeof e.target === "object" ? e.target.id : e.target;
      return sid === d.id || tid === d.id ? 0.8 : 0.03;
    });
  });

  svg.on("click", () => {
    nodeEls.attr("opacity", 1);
    labelEls.attr("opacity", 1);
    linkEls.attr("stroke-opacity", 0.6);
  });

  /* ── filtering ─────────────────────────────────────────────── */
  const searchInput = document.getElementById("search");
  const initiativeSel = document.getElementById("initiative");
  const docTypeSel = document.getElementById("docType");
  const focusCheck = document.getElementById("focusMode");

  /* Pre-build adjacency for fast neighbour lookups */
  const adjacency = new Map(); // nodeId → Set of neighbour nodeIds
  edges.forEach(e => {
    const sid = typeof e.source === "object" ? e.source.id : e.source;
    const tid = typeof e.target === "object" ? e.target.id : e.target;
    if (!adjacency.has(sid)) adjacency.set(sid, new Set());
    if (!adjacency.has(tid)) adjacency.set(tid, new Set());
    adjacency.get(sid).add(tid);
    adjacency.get(tid).add(sid);
  });

  function applyFilters() {
    const q = searchInput.value.toLowerCase();
    const ini = initiativeSel.value;
    const dt = docTypeSel.value;
    const st = statusSel.value;
    const et = edgeSel.value;
    const focus = focusCheck.checked;

    const anyFilterActive = q || ini !== "all" || dt !== "all" || st !== "all";

    /* Step 1: find primary matches */
    const primaryIds = new Set();
    nodes.forEach(n => {
      let show = true;
      if (q && !n.id.toLowerCase().includes(q) && !n.title.toLowerCase().includes(q)) show = false;
      if (ini !== "all" && n.initiative !== ini) show = false;
      if (dt !== "all" && n.doc_type !== dt) show = false;
      if (st !== "all" && n.status !== st) show = false;
      if (show) primaryIds.add(n.id);
    });

    /* Step 2: in focus mode, expand to include neighbours of primary nodes */
    const visibleIds = new Set(primaryIds);
    if (focus && anyFilterActive) {
      primaryIds.forEach(id => {
        const neighbours = adjacency.get(id);
        if (neighbours) neighbours.forEach(nid => visibleIds.add(nid));
      });
    }

    /* Step 3: apply visibility — primary nodes full opacity, neighbours dimmed */
    nodeEls
      .attr("display", d => (visibleIds.has(d.id) ? null : "none"))
      .attr("opacity", d => (primaryIds.has(d.id) ? 1 : 0.45));
    labelEls
      .attr("display", d => (visibleIds.has(d.id) ? null : "none"))
      .attr("opacity", d => (primaryIds.has(d.id) ? 1 : 0.4));

    let visibleEdges = 0;
    linkEls.attr("display", d => {
      const sid = typeof d.source === "object" ? d.source.id : d.source;
      const tid = typeof d.target === "object" ? d.target.id : d.target;
      const typeOk = et === "all" || d.type === et;
      /* In focus mode, show edge if at least one end is primary and both are visible */
      const bothVisible = visibleIds.has(sid) && visibleIds.has(tid);
      const hasPrimary = !focus || !anyFilterActive || primaryIds.has(sid) || primaryIds.has(tid);
      const show = bothVisible && typeOk && hasPrimary;
      if (show) visibleEdges++;
      return show ? null : "none";
    });

    updateStats(visibleIds.size, visibleEdges);
  }

  [searchInput, initiativeSel, docTypeSel, statusSel, edgeSel, focusCheck].forEach(el => {
    const evt = el.tagName === "INPUT" && el.type === "text" ? "input" : "change";
    el.addEventListener(evt, applyFilters);
  });

  /* Deep link from the status board: index.html#<ID> prefills the search box. */
  if (location.hash.length > 1) {
    searchInput.value = decodeURIComponent(location.hash.slice(1));
    applyFilters();
  }

  /* ── helpers ───────────────────────────────────────────────── */
  function updateStats(nodeCount, edgeCount) {
    document.getElementById("stats").textContent =
      `${nodeCount} nodes · ${edgeCount} edges · built ${data.built_at.slice(0, 10)}`;
  }

  function drag(sim) {
    return d3
      .drag()
      .on("start", (event, d) => {
        if (!event.active) sim.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) sim.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });
  }
})();
