/* Status board — the second view over the page data `wikiphant viz` builds (data.json), next
 * to the force graph in graph-viz.js. Columns are lifecycle statuses, cards are source
 * documents, and the drawer fetches the document's markdown from the server's /files/ route
 * so a card can be read in place.
 *
 * The page names no document type or status. Type tabs follow the workspace config's type
 * blocks, a type tab's columns follow that type's statuses, both in config order, and
 * "retired" is a status its type marks as not live. */
(async function () {
  "use strict";

  /* ── fixed vocabularies ──────────────────────────────────────── */
  /* Luminous palette — muted warm hues that read on the light paper background, matched to
   * the CSS tokens in board.html. Types and statuses take colours by their config position. */
  const PALETTE = [
    "#2f6d8c",
    "#7d5aa6",
    "#3f7d54",
    "#b0572f",
    "#b5792f",
    "#c08a2e",
    "#b23a26",
    "#5f7f8c",
    "#8c5f7d",
    "#6d8c2f",
    "#a99e88",
  ];
  const WIKI_COLOR = "#8a8172";
  /* Wiki pages carry no lifecycle status. The board synthesizes a freshness state from
   * git dates: fresh (page newer than its sources), stale (a source changed after it),
   * orphaned (no resolvable sources). These are the columns of the Wiki tab. */
  const FRESHNESS_ORDER = ["stale", "fresh", "orphaned"];
  const FRESHNESS_COLORS = { stale: "#c08a2e", fresh: "#3f7d54", orphaned: "#a99e88" };

  const DAY = 86400000;
  const daysSince = iso => {
    if (!iso) return null;
    const t = Date.parse(iso);
    return isNaN(t) ? null : Math.floor((Date.now() - t) / DAY);
  };
  function relTime(iso) {
    const d = daysSince(iso);
    if (d == null) return "";
    if (d <= 0) return "today";
    if (d === 1) return "1d ago";
    if (d < 30) return `${d}d ago`;
    if (d < 365) return `${Math.round(d / 30)}mo ago`;
    return `${(d / 365).toFixed(1).replace(/\.0$/, "")}y ago`;
  }
  const fmtDate = iso => (iso ? iso.slice(0, 10) : "");

  /* [outbound label, inbound label] per edge type. Directions follow the graph builder:
   * related/resolves run source → target as authored; supersedes and refined_by are emitted
   * successor → predecessor; sources runs wiki page → cited document. */
  const EDGE_LABELS = {
    supersedes: ["Supersedes", "Superseded by"],
    resolves: ["Resolves", "Resolved by"],
    refined_by: ["Refines", "Refined by"],
    blocked_by: ["Blocked by", "Blocks"],
    related: ["Links to", "Linked from"],
    sources: ["Sources", "Cited by wiki page"],
  };
  const EDGE_ORDER = Object.keys(EDGE_LABELS);

  /* Any token shaped like a document id; a match is only linkified when the data holds it. */
  const ID_SOURCE = String.raw`\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+\b`;

  /* ── DOM helpers ─────────────────────────────────────────────── */
  const $ = id => document.getElementById(id);
  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "style" && v === "") continue;
      else n.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of children.flat()) {
      if (c == null) continue;
      n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return n;
  }
  const escapeHtml = s =>
    String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const countBy = (items, keyFn) =>
    items.reduce((acc, it) => {
      const k = keyFn(it);
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});
  const pushTo = (map, k, v) => {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  };
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

  /* ── load the page data ─────────────────────────────────────── */
  const boardEl = $("board");
  let data;
  try {
    const resp = await fetch("data.json", { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    data = await resp.json();
  } catch (err) {
    boardEl.innerHTML =
      `<div class="error-box"><h3>Could not load the page data</h3>` +
      `<p>${escapeHtml(err.message)}</p>` +
      `<p>The board reads <code>data.json</code> from the server that <code>wikiphant viz</code> starts. ` +
      `Run <code>wikiphant viz</code> in the workspace and open the URL it prints.</p></div>`;
    return;
  }

  /* ── vocabularies from the workspace config ──────────────────── */
  /* Configured types in config order, then any type the data holds that the config does not
   * name, so a document with an unknown type still shows. Wiki is a tab too, but it holds no
   * lifecycle status, so it lives on its own scope (wikiDocs) rather than in this list. */
  const TYPE_ORDER = [
    ...data.types,
    ...new Set(data.nodes.map(n => n.doc_type).filter(t => t !== "wiki" && !data.types.includes(t))),
  ];
  const TYPE_GROUPS = Object.fromEntries(
    TYPE_ORDER.map((t, i) => [t, { label: t.toUpperCase(), color: PALETTE[i % PALETTE.length] }]),
  );
  TYPE_GROUPS.wiki = { label: "WIKI", color: WIKI_COLOR };
  const STATUS_ORDER = data.statuses;
  const isRetired = d => (data.retiredByType[d.doc_type] || []).includes(d.status);
  const statusColor = s =>
    FRESHNESS_COLORS[s] || (STATUS_ORDER.includes(s) ? PALETTE[STATUS_ORDER.indexOf(s) % PALETTE.length] : "#8a8172");
  const statusRank = s => {
    const i = STATUS_ORDER.indexOf(s);
    return i === -1 ? STATUS_ORDER.length : i;
  };

  /* ── indexes ─────────────────────────────────────────────────── */
  const allNodes = data.nodes;
  const byId = new Map(allNodes.map(n => [n.id, n]));
  const byPath = new Map(allNodes.map(n => [n.path, n]));
  const edges = data.edges.filter(e => byId.has(e.source) && byId.has(e.target));
  const outbound = new Map();
  const inbound = new Map();
  edges.forEach(e => {
    pushTo(outbound, e.source, e);
    pushTo(inbound, e.target, e);
  });
  const isWiki = id => byId.get(id)?.doc_type === "wiki";

  /** Documents linked to `id` in either direction, wiki pages excluded. */
  const neighbourCache = new Map();
  function neighboursOf(id) {
    if (neighbourCache.has(id)) return neighbourCache.get(id);
    const set = new Set();
    (outbound.get(id) || []).forEach(e => {
      if (!isWiki(e.target)) set.add(e.target);
    });
    (inbound.get(id) || []).forEach(e => {
      if (!isWiki(e.source)) set.add(e.source);
    });
    set.delete(id);
    neighbourCache.set(id, set);
    return set;
  }

  /* Lifecycle documents: everything with a status, wiki excluded. `modified`/`created`
   * are git author dates. Wiki pages get their own scope (wikiDocs) below. */
  const docs = allNodes
    .filter(n => n.doc_type !== "wiki" && n.status)
    .map(n => {
      const ins = inbound.get(n.id) || [];
      return {
        ...n,
        group: n.doc_type,
        linkCount: neighboursOf(n.id).size,
        wikiCitations: ins.filter(e => e.type === "sources").length,
        hasInbound: ins.some(e => !isWiki(e.source)),
        hasOutbound: (outbound.get(n.id) || []).length > 0,
        hasResolver: ins.some(e => e.type === "resolves"),
      };
    });

  /* Wiki pages, keyed on freshness instead of a lifecycle status. A page is stale when a
   * source it cites was modified after the page itself, orphaned when no cited source
   * resolves to a node. A page or source without dates reads as fresh. */
  const wikiDocs = allNodes
    .filter(n => n.doc_type === "wiki")
    .map(n => {
      const srcEdges = (outbound.get(n.id) || []).filter(e => e.type === "sources");
      const srcMods = srcEdges.map(e => byId.get(e.target)?.modified).filter(Boolean);
      let status;
      if (!srcEdges.length) status = "orphaned";
      else if (n.modified && srcMods.some(s => Date.parse(s) > Date.parse(n.modified))) status = "stale";
      else status = "fresh";
      return {
        ...n,
        group: "wiki",
        status,
        sourceCount: srcEdges.length,
        staleSources: srcMods.filter(s => n.modified && Date.parse(s) > Date.parse(n.modified)).length,
      };
    });
  const wikiById = new Map(wikiDocs.map(w => [w.id, w]));

  /* ── state ───────────────────────────────────────────────────── */
  const params = new URLSearchParams(location.search);
  const VALID_TABS = new Set(["all", ...TYPE_ORDER, "wiki"]);
  const state = {
    tab: VALID_TABS.has(params.get("tab")) ? params.get("tab") : "all",
    q: "",
    initiative: "all",
    owner: "all",
    tags: new Set(),
    sort: "id",
    links: "any",
    groupByType: true,
    hideRetired: false,
    linkedTo: null,
    collapsed: new Set(),
    selected: null,
  };

  /* Initiative and owner scope both surfaces — columns, tiles, and tags. */
  const inScope = d =>
    (state.initiative === "all" || d.initiative === state.initiative) &&
    (state.owner === "all" || (d.owners || []).includes(state.owner));

  const scopeDocs = () =>
    state.tab === "wiki"
      ? wikiDocs.filter(d => state.initiative === "all" || d.initiative === state.initiative)
      : docs.filter(d => (state.tab === "all" || d.group === state.tab) && inScope(d));

  function matches(d) {
    if (state.q) {
      const hay = `${d.id} ${d.title} ${d.summary || ""} ${(d.tags || []).join(" ")}`.toLowerCase();
      for (const tok of state.q.toLowerCase().split(/\s+/).filter(Boolean)) {
        if (!hay.includes(tok)) return false;
      }
    }
    /* Wiki cards carry no tags, links, or lifecycle status, so only search and focus apply. */
    if (d.group === "wiki") {
      return !(state.linkedTo && d.id !== state.linkedTo && !neighboursOf(state.linkedTo).has(d.id));
    }
    if (state.tags.size) {
      /* Faceted: OR inside a namespace (topic/a or topic/b), AND across namespaces (… and kind/x). */
      const byNs = new Map();
      state.tags.forEach(t => pushTo(byNs, t.includes("/") ? t.split("/")[0] : "", t));
      const own = new Set(d.tags || []);
      for (const list of byNs.values()) if (!list.some(t => own.has(t))) return false;
    }
    switch (state.links) {
      case "no-inbound":
        if (d.hasInbound) return false;
        break;
      case "no-outbound":
        if (d.hasOutbound) return false;
        break;
      case "uncited":
        if (d.wikiCitations > 0) return false;
        break;
      case "unresolved":
        if (d.hasResolver) return false;
        break;
      case "unreferenced":
        if (d.hasInbound || d.wikiCitations > 0) return false;
        break;
    }
    if (state.hideRetired && isRetired(d)) return false;
    if (state.linkedTo && d.id !== state.linkedTo && !neighboursOf(state.linkedTo).has(d.id)) return false;
    return true;
  }

  const SORTS = {
    id: (a, b) => collator.compare(a.id, b.id),
    modified: (a, b) => (b.modified || "").localeCompare(a.modified || "") || collator.compare(a.id, b.id),
    created: (a, b) => (b.created || "").localeCompare(a.created || "") || collator.compare(a.id, b.id),
    date: (a, b) => (b.date || "").localeCompare(a.date || "") || collator.compare(a.id, b.id),
    title: (a, b) => collator.compare(a.title, b.title),
    links: (a, b) => (b.linkCount || 0) - (a.linkCount || 0) || collator.compare(a.id, b.id),
  };

  /** Column set for the current tab: the statuses some document in scope holds, in the tab
   * type's config order (every type's, on the All tab), then any status the data holds that the
   * config does not name, so an invalid status stays visible. Empty columns are left out, and
   * with retired documents hidden their columns empty out with them. The Wiki tab uses
   * freshness columns instead. */
  function columnsFor(scope) {
    if (state.tab === "wiki") return FRESHNESS_ORDER.slice();
    const present = new Set(scope.map(d => d.status));
    const order = data.statusesByType[state.tab] || STATUS_ORDER;
    const cols = order.filter(s => present.has(s));
    [...present]
      .sort((a, b) => statusRank(a) - statusRank(b) || a.localeCompare(b))
      .forEach(s => {
        if (!cols.includes(s)) cols.push(s);
      });
    return cols;
  }

  /* ── render: tiles ───────────────────────────────────────────── */
  function renderTiles() {
    const typeScope = docs.filter(inScope);
    const wikiScope = wikiDocs.filter(d => state.initiative === "all" || d.initiative === state.initiative);
    const tilesEl = $("tiles");
    tilesEl.innerHTML = "";
    tilesEl.append(tileEl("all", typeScope, null));
    for (const g of TYPE_ORDER) {
      if (typeScope.some(d => d.group === g))
        tilesEl.append(
          tileEl(
            g,
            typeScope.filter(d => d.group === g),
            null,
          ),
        );
    }
    if (wikiScope.length) tilesEl.append(tileEl("wiki", wikiScope, FRESHNESS_ORDER));
    $("group-field").hidden = state.tab !== "all";
  }

  /** One type/status tile. `order` fixes the segment order (freshness for wiki); otherwise
   * segments follow the lifecycle rank. */
  function tileEl(key, items, order) {
    const counts = countBy(items, d => d.status);
    const ordered = order
      ? order.filter(s => counts[s])
      : Object.keys(counts).sort((a, b) => statusRank(a) - statusRank(b) || a.localeCompare(b));
    const tile = el("button", {
      class: "tile",
      type: "button",
      role: "tab",
      "aria-selected": String(state.tab === key),
      "data-tab": key,
    });
    const name = key === "all" ? "All documents" : TYPE_GROUPS[key].label;
    tile.append(
      el(
        "div",
        { class: "tile-head" },
        el("span", { class: "tile-name", style: key === "all" ? "" : `color:${TYPE_GROUPS[key].color}` }, name),
        el("span", { class: "tile-count" }, String(items.length)),
      ),
    );
    const bar = el("div", {
      class: "bar",
      role: "img",
      "aria-label": ordered.map(s => `${counts[s]} ${s}`).join(", "),
    });
    ordered.forEach(s =>
      bar.append(
        el("span", {
          style: `width:${((100 * counts[s]) / (items.length || 1)).toFixed(2)}%;background:${statusColor(s)}`,
          title: `${s}: ${counts[s]}`,
        }),
      ),
    );
    tile.append(bar);
    tile.append(el("div", { class: "tile-sub" }, ordered.map(s => `${counts[s]} ${s}`).join(" · ") || "none"));
    tile.addEventListener("click", () => {
      state.tab = key;
      const url = new URL(location.href);
      if (key === "all") url.searchParams.delete("tab");
      else url.searchParams.set("tab", key);
      history.replaceState(null, "", url);
      render();
    });
    return tile;
  }

  /* ── render: tag facets ──────────────────────────────────────── */
  function renderTags(scope) {
    const counts = countBy(
      scope.flatMap(d => d.tags || []),
      t => t,
    );
    const tags = Object.keys(counts).sort();
    /* Keep a selected tag visible even when the current tab has no document carrying it. */
    state.tags.forEach(t => {
      if (!(t in counts)) {
        counts[t] = 0;
        tags.push(t);
      }
    });
    const bar = $("tagbar");
    bar.innerHTML = "";
    if (!tags.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.append(el("span", { class: "lbl" }, "Tags"));
    for (const t of tags) {
      const chip = el(
        "button",
        { class: "tag-chip", type: "button", "aria-pressed": String(state.tags.has(t)) },
        t,
        el("span", { class: "n" }, String(counts[t])),
      );
      chip.addEventListener("click", () => {
        if (state.tags.has(t)) state.tags.delete(t);
        else state.tags.add(t);
        render();
      });
      bar.append(chip);
    }
    bar.append(el("span", { class: "hint" }, "Tags in one namespace combine with OR, across namespaces with AND"));
  }

  /* ── render: board ───────────────────────────────────────────── */
  function renderBoard(scope) {
    const visible = scope.filter(matches).sort(SORTS[state.sort]);
    const cols = columnsFor(scope);
    const linked = state.selected ? neighboursOf(state.selected) : new Set();
    boardEl.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (const status of cols) {
      const items = visible.filter(d => d.status === status);
      const total = scope.filter(d => d.status === status).length;
      const collapsed = state.collapsed.has(status);
      const col = el("section", {
        class: `column${collapsed ? " collapsed" : ""}`,
        "data-status": status,
        "aria-label": `${status}: ${items.length} of ${total}`,
      });
      const head = el(
        "header",
        { class: "col-head", title: collapsed ? "Expand column" : "Collapse column" },
        el("span", { class: "dot", style: `background:${statusColor(status)}` }),
        el("h3", {}, status),
        el("span", { class: "count" }, items.length === total ? String(total) : `${items.length} / ${total}`),
      );
      head.addEventListener("click", () => {
        if (state.collapsed.has(status)) state.collapsed.delete(status);
        else state.collapsed.add(status);
        renderBoard(scopeDocs());
      });
      col.append(head);
      const body = el("div", { class: "col-body" });
      if (!items.length) {
        body.append(el("div", { class: "empty" }, total ? "No matches in this column" : `No ${status} documents`));
      } else if (state.tab === "all" && state.groupByType) {
        for (const g of TYPE_ORDER) {
          const gi = items.filter(d => d.group === g);
          if (!gi.length) continue;
          body.append(el("div", { class: "group-head" }, `${TYPE_GROUPS[g].label} · ${gi.length}`));
          gi.forEach(d => body.append(card(d, linked)));
        }
      } else {
        items.forEach(d => body.append(card(d, linked)));
      }
      col.append(body);
      frag.append(col);
    }
    boardEl.append(frag);
    const built = data.built_at ? ` · graph built ${data.built_at.slice(0, 10)}` : "";
    $("stats").textContent = `${visible.length} of ${scope.length} documents${built}`;
  }

  function card(d, linked) {
    const isW = d.group === "wiki";
    const color = TYPE_GROUPS[d.group].color;
    const badge = TYPE_GROUPS[d.group].label;
    const classes = ["card"];
    if (state.selected === d.id) classes.push("selected");
    else if (linked.has(d.id)) classes.push("linked");
    const c = el("article", {
      class: classes.join(" "),
      tabindex: "0",
      role: "button",
      "data-id": d.id,
      style: `--type:${color}`,
      "aria-label": `${d.id}: ${d.title}`,
    });
    const updated = relTime(d.modified) || d.date || "";
    const dateTitle = `Created ${fmtDate(d.created) || "—"} · Updated ${fmtDate(d.modified) || d.date || "—"}`;
    c.append(
      el(
        "div",
        { class: "card-head" },
        el("span", { class: "badge" }, badge),
        el("span", { class: "id", title: d.id }, isW ? d.id.split("/").pop() : d.id),
        el("span", { class: "date", title: dateTitle }, updated),
      ),
    );
    c.append(el("h4", { class: "title" }, d.title));
    if (d.summary) c.append(el("p", { class: "summary" }, d.summary));
    const foot = el("div", { class: "card-foot" });
    if (isW) {
      foot.append(
        el(
          "span",
          { class: "freshness", style: `color:${statusColor(d.status)}` },
          el("span", { class: "fdot", style: `background:${statusColor(d.status)}` }),
          d.status === "stale" && d.staleSources
            ? `stale · ${d.staleSources} source${d.staleSources === 1 ? "" : "s"}`
            : d.status,
        ),
      );
      foot.append(el("span", { class: "links" }, `${d.sourceCount} source${d.sourceCount === 1 ? "" : "s"}`));
    } else {
      const tags = el("div", { class: "tags" });
      (d.tags || []).forEach(t => tags.append(el("span", {}, t)));
      foot.append(tags);
      const parts = [`${d.linkCount} link${d.linkCount === 1 ? "" : "s"}`];
      if (d.wikiCitations) parts.push(`${d.wikiCitations} wiki`);
      foot.append(
        el("span", { class: "links", title: "Linked documents · wiki pages citing this document" }, parts.join(" · ")),
      );
    }
    c.append(foot);
    const open = () => {
      location.hash = encodeURIComponent(d.id);
    };
    c.addEventListener("click", open);
    c.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
    return c;
  }

  function renderActiveFilters() {
    const wrap = $("active-filters");
    wrap.innerHTML = "";
    if (state.linkedTo) {
      const chip = el("span", { class: "chip-active" }, `Linked to ${state.linkedTo}`);
      const x = el("button", { type: "button", "aria-label": "Remove linked-to filter" }, "×");
      x.addEventListener("click", () => {
        state.linkedTo = null;
        render();
      });
      chip.append(x);
      wrap.append(chip);
    }
    const any =
      state.q ||
      state.tags.size ||
      state.links !== "any" ||
      state.owner !== "all" ||
      state.hideRetired ||
      state.linkedTo;
    $("clear").hidden = !any;
  }

  function render() {
    renderTiles();
    const scope = scopeDocs();
    renderTags(scope);
    renderBoard(scope);
    renderActiveFilters();
  }

  /* Refresh the selected/linked rings without rebuilding the columns, so scroll positions hold. */
  function refreshHighlights() {
    const linked = state.selected ? neighboursOf(state.selected) : new Set();
    boardEl.querySelectorAll(".card").forEach(c => {
      const id = c.dataset.id;
      c.classList.toggle("selected", id === state.selected);
      c.classList.toggle("linked", id !== state.selected && linked.has(id));
    });
  }

  /* ── toolbar wiring ──────────────────────────────────────────── */
  const initiatives = [...new Set(docs.map(d => d.initiative).filter(Boolean))].sort();
  if (initiatives.length > 1) {
    const sel = $("initiative");
    initiatives.forEach(i => sel.append(el("option", { value: i }, i)));
    $("initiative-field").hidden = false;
    sel.addEventListener("change", () => {
      state.initiative = sel.value;
      render();
    });
  }
  const owners = [...new Set(docs.flatMap(d => d.owners))].sort(collator.compare);
  if (owners.length) {
    const sel = $("owner");
    owners.forEach(o => sel.append(el("option", { value: o }, o)));
    $("owner-field").hidden = false;
    sel.addEventListener("change", () => {
      state.owner = sel.value;
      render();
    });
  }
  $("search").addEventListener("input", e => {
    state.q = e.target.value.trim();
    render();
  });
  $("links").addEventListener("change", e => {
    state.links = e.target.value;
    render();
  });
  $("sort").addEventListener("change", e => {
    state.sort = e.target.value;
    render();
  });
  $("groupByType").addEventListener("change", e => {
    state.groupByType = e.target.checked;
    render();
  });
  $("hideRetired").addEventListener("change", e => {
    state.hideRetired = e.target.checked;
    render();
  });
  $("clear").addEventListener("click", () => {
    state.q = "";
    $("search").value = "";
    state.tags.clear();
    state.links = "any";
    $("links").value = "any";
    state.owner = "all";
    $("owner").value = "all";
    state.hideRetired = false;
    $("hideRetired").checked = false;
    state.linkedTo = null;
    render();
  });

  /* ── reader drawer ───────────────────────────────────────────── */
  const drawer = $("drawer");
  const backdrop = $("backdrop");
  const bodyEl = $("doc-body");
  const bodyCache = new Map();
  let currentNode = null;

  marked.use({ gfm: true, breaks: false });

  /** The served file's URL: the server answers under /files/ for files git would commit. */
  const fileUrl = path => "files/" + path.split("/").map(encodeURIComponent).join("/");

  async function fetchDoc(node) {
    if (bodyCache.has(node.id)) return bodyCache.get(node.id);
    const resp = await fetch(fileUrl(node.path), { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${node.path}`);
    /* Frontmatter fields arrive parsed in the page data; the reader only needs the body. */
    const body = (await resp.text())
      .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, "")
      .replace(/^(\r?\n)+/, "");
    bodyCache.set(node.id, body);
    return body;
  }

  function relationGroups(node) {
    const groups = [];
    const outs = outbound.get(node.id) || [];
    const ins = inbound.get(node.id) || [];
    const types = [...EDGE_ORDER, ...new Set([...outs, ...ins].map(e => e.type).filter(t => !EDGE_LABELS[t]))];
    for (const type of types) {
      const [outLabel, inLabel] = EDGE_LABELS[type] || [`${type} →`, `← ${type}`];
      const o = outs.filter(e => e.type === type).map(e => byId.get(e.target));
      const i = ins.filter(e => e.type === type).map(e => byId.get(e.source));
      if (o.length) groups.push({ label: outLabel, items: o });
      if (i.length) groups.push({ label: inLabel, items: i });
    }
    return groups;
  }

  function renderRelations(node) {
    const host = $("doc-relations-body");
    host.innerHTML = "";
    const groups = relationGroups(node);
    if (!groups.length) {
      host.append(el("p", { class: "rel-none" }, "No links in either direction."));
    }
    for (const g of groups) {
      const list = el("ul");
      g.items
        .sort((a, b) => collator.compare(a.id, b.id))
        .forEach(n => {
          const a = el(
            "a",
            { href: "#" + encodeURIComponent(n.id), title: n.title },
            el("span", { class: "rid" }, n.id),
            el("span", { class: "rtitle" }, n.title),
            n.status ? el("span", { class: "rstatus", style: `color:${statusColor(n.status)}` }, n.status) : null,
          );
          list.append(el("li", {}, a));
        });
      host.append(el("div", { class: "rel-group" }, el("h5", {}, `${g.label} · ${g.items.length}`), list));
    }
    $("focus-linked").hidden = neighboursOf(node.id).size === 0;
  }

  function renderHead(node) {
    const group = TYPE_GROUPS[node.doc_type];
    const head = $("doc-head");
    head.innerHTML = "";
    head.append(el("span", { class: "badge", style: `--type:${group.color}` }, group.label));
    head.append(el("span", { class: "id" }, node.id));
    if (node.status)
      head.append(
        el(
          "span",
          { class: "status-pill" },
          el("span", { class: "dot", style: `background:${statusColor(node.status)}` }),
          node.status,
        ),
      );
    const w = wikiById.get(node.id);
    if (w)
      head.append(
        el(
          "span",
          {
            class: "status-pill",
            title: `${w.sourceCount} sources${w.staleSources ? `, ${w.staleSources} changed since this page` : ""}`,
          },
          el("span", { class: "dot", style: `background:${statusColor(w.status)}` }),
          w.status,
        ),
      );
    if (node.date) head.append(el("span", {}, node.date));
    if (node.initiative) head.append(el("span", {}, node.initiative));
    if (node.wiki_type) head.append(el("span", {}, `${node.wiki_type} · ${node.intent || ""}`));
    $("doc-title").textContent = node.title;
    $("doc-summary").textContent = node.summary || "";
    $("doc-summary").hidden = !node.summary;

    const meta = $("doc-meta");
    meta.innerHTML = "";
    const row = (label, value) => {
      if (value == null || value === "" || (Array.isArray(value) && !value.length)) return;
      meta.append(el("dt", {}, label), el("dd", {}, value));
    };
    const tagList = list => list.map(t => el("span", { class: "tag" }, t));
    row("Owners", node.owners.join(", "));
    row("Reviewers", node.reviewers.join(", "));
    row("Aliases", node.aliases.join(", "));
    if (node.generated_at)
      row("Generated", `${node.generated_at}${node.generated_by ? ` by ${node.generated_by}` : ""}`);
    if (node.created) row("Created", `${fmtDate(node.created)} (${relTime(node.created)})`);
    if (node.modified)
      row(
        "Last modified",
        `${fmtDate(node.modified)} (${relTime(node.modified)})${node.commits ? ` · ${node.commits} commit${node.commits === 1 ? "" : "s"}` : ""}`,
      );
    if (node.tags?.length) row("Tags", tagList(node.tags));
    row("Path", el("a", { href: fileUrl(node.path), target: "_blank", rel: "noopener", class: "mono" }, node.path));

    $("drawer-crumb").textContent = node.path;
    $("drawer-raw").href = fileUrl(node.path);
    $("drawer-graph").href = "./#" + encodeURIComponent(node.id);
  }

  function linkifyIds(root) {
    const test = new RegExp(ID_SOURCE);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n =>
        n.parentElement && !n.parentElement.closest("a, code, pre") && test.test(n.nodeValue)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT,
    });
    const texts = [];
    let n;
    while ((n = walker.nextNode())) texts.push(n);
    for (const text of texts) {
      const re = new RegExp(ID_SOURCE, "g");
      const frag = document.createDocumentFragment();
      let last = 0,
        m;
      while ((m = re.exec(text.nodeValue))) {
        const id = m[0];
        if (!byId.has(id)) continue;
        frag.append(text.nodeValue.slice(last, m.index));
        frag.append(el("a", { href: "#" + encodeURIComponent(id), class: "doc-ref", title: byId.get(id).title }, id));
        last = m.index + id.length;
      }
      if (last === 0) continue;
      frag.append(text.nodeValue.slice(last));
      text.replaceWith(frag);
    }
  }

  function renderBody(node, body) {
    /* The body's leading H1 repeats the id and title already shown in the header. */
    const md = body.replace(/^\s*#\s+(.*)\n+/, (m, h) => (h.includes(node.id) ? "" : m));
    bodyEl.innerHTML = DOMPurify.sanitize(marked.parse(md), { ADD_ATTR: ["target"] });
    linkifyIds(bodyEl);
    bodyEl.querySelectorAll("a[href]").forEach(a => {
      if (/^https?:/i.test(a.getAttribute("href"))) {
        a.target = "_blank";
        a.rel = "noopener";
      }
    });
  }

  /** Map a link inside the reader to a graph node id: `#ID`, a bare id, or a relative path
   * that resolves to a node's file. Returns null for anything external. */
  function resolveHref(href, from) {
    if (!href) return null;
    if (href.startsWith("#")) {
      const id = decodeURIComponent(href.slice(1));
      return byId.has(id) ? id : null;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null;
    const clean = href.split("#")[0].split("?")[0];
    if (byId.has(clean)) return clean;
    const stack = from.path.split("/").slice(0, -1);
    for (const p of clean.split("/")) {
      if (p === "..") stack.pop();
      else if (p && p !== ".") stack.push(p);
    }
    const target = stack.join("/");
    const hit = byPath.get(target) || byPath.get(target + ".md");
    if (hit) return hit.id;
    const file = clean.split("/").pop();
    const byFile = file ? allNodes.find(n => n.path.endsWith("/" + file)) : null;
    return byFile ? byFile.id : null;
  }

  async function openDoc(id) {
    const node = byId.get(id);
    if (!node) {
      showDrawer();
      currentNode = null;
      $("doc-head").innerHTML = "";
      $("doc-title").textContent = id;
      $("doc-summary").hidden = true;
      $("doc-meta").innerHTML = "";
      $("doc-relations-body").innerHTML = "";
      bodyEl.innerHTML = `<div class="error-box"><h3>Unknown document</h3><p><code>${escapeHtml(id)}</code> is not in the page data. Restart <code>wikiphant viz</code> if the document was created after it started.</p></div>`;
      return;
    }
    currentNode = node;
    state.selected = id;
    refreshHighlights();
    showDrawer();
    renderHead(node);
    renderRelations(node);
    bodyEl.innerHTML = '<div class="loading">Loading…</div>';
    $("drawer-scroll").scrollTop = 0;
    try {
      const body = await fetchDoc(node);
      if (currentNode !== node) return;
      renderBody(node, body);
    } catch (err) {
      if (currentNode !== node) return;
      bodyEl.innerHTML = `<div class="error-box"><h3>Could not load the document</h3><p>${escapeHtml(err.message)}</p><p>The reader fetches <code>${escapeHtml(node.path)}</code> from the server <code>wikiphant viz</code> starts, which serves only files git would commit, as listed when it started: an ignored or excluded document, or one created since, does not open.</p></div>`;
    }
  }

  function showDrawer() {
    drawer.classList.add("open");
    backdrop.classList.add("show");
    drawer.setAttribute("aria-hidden", "false");
  }

  function closeDrawer({ pushState = true } = {}) {
    if (pushState && location.hash) history.pushState(null, "", location.pathname + location.search);
    drawer.classList.remove("open");
    backdrop.classList.remove("show");
    drawer.setAttribute("aria-hidden", "true");
    currentNode = null;
    state.selected = null;
    refreshHighlights();
  }

  drawer.addEventListener("click", e => {
    const a = e.target.closest("a[href]");
    if (!a || !currentNode) return;
    const id = resolveHref(a.getAttribute("href"), currentNode);
    if (id) {
      e.preventDefault();
      location.hash = encodeURIComponent(id);
    }
  });
  $("drawer-close").addEventListener("click", () => closeDrawer());
  backdrop.addEventListener("click", () => closeDrawer());
  $("drawer-back").addEventListener("click", () => history.back());
  $("drawer-copy").addEventListener("click", async () => {
    if (!currentNode) return;
    try {
      await navigator.clipboard.writeText(currentNode.id);
      $("drawer-copy").textContent = "Copied";
    } catch {
      $("drawer-copy").textContent = "Copy failed";
    }
    setTimeout(() => {
      $("drawer-copy").textContent = "Copy id";
    }, 1200);
  });
  $("focus-linked").addEventListener("click", e => {
    e.preventDefault();
    if (!currentNode) return;
    state.linkedTo = currentNode.id;
    if (state.tab !== "all" && currentNode.doc_type !== state.tab) {
      state.tab = "all";
      const url = new URL(location.href);
      url.searchParams.delete("tab");
      history.replaceState(null, "", url);
    }
    closeDrawer();
    render();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && drawer.classList.contains("open")) {
      closeDrawer();
      return;
    }
    if (
      e.key === "/" &&
      !drawer.classList.contains("open") &&
      document.activeElement !== $("search") &&
      !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || "")
    ) {
      e.preventDefault();
      $("search").focus();
    }
  });

  /* ── routing: the hash is the open document ──────────────────── */
  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id) openDoc(id);
    else if (drawer.classList.contains("open")) closeDrawer({ pushState: false });
  }
  window.addEventListener("hashchange", route);

  render();
  route();
})();
