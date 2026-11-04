/**
 * `viz [--port=<n>] [--config=<path>]` — serve the graph view and the status board for
 * the workspace, on loopback.
 *
 * The pages are static files shipped in this package (`viz/`). Everything they show
 * comes from one JSON document built here at startup, by the same graph build that
 * `graph build` and `query_graph` use, plus the git dates graph.json does not carry.
 * Nothing is written to the workspace. An earlier version of this app read graph.json
 * and a meta.json sidecar from disk and served the repository root to reach them, and
 * that root-serving server is how one documented npm script once published every
 * source file plus a git-excluded private compartment to the local network without
 * authentication. The .git/info/exclude compartment is a publish boundary; a
 * root-serving static server turned it into a query-boundary problem.
 *
 * Two rules close that while keeping the in-page reader working:
 *
 *   1. The listener binds to loopback, never to every interface.
 *   2. Under /files/, a request is answered only when its path is a file git would let
 *      you commit — tracked, or untracked and not ignored — as listed at startup.
 *      Anything ignored or excluded is a 404, indistinguishable from a missing file.
 *      The page data keeps the same boundary: a document git would not commit is
 *      dropped from it with every edge that touches it, so its title and summary
 *      cannot reach the browser by a route its file cannot.
 *
 * The board's type tabs and status columns follow the configuration's type blocks in
 * config order, and "retired" means a status its type marks as not live. The pages name
 * neither vocabulary, so a workspace that changes its statuses needs no change here.
 *
 * The data is built once; a corpus edit shows after a restart.
 */

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { parseArgs } from "node:util";
import { buildGraphCore, type BuildGraphOptions } from "@docs-mcp/core/features/graph/build.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { parseFrontmatter } from "@docs-mcp/core/kernel/md/frontmatter.js";
import type { GraphEdge, GraphNode } from "@docs-mcp/core/kernel/types.js";
import { createEngineFromDir } from "@docs-mcp/host/engine.js";
import { gitVisibleFiles } from "@docs-mcp/host/git.js";
import { loadWorkspaceHooks } from "@docs-mcp/host/hooks-loader.js";
import type { CliIo } from "../main.js";
import { allStatusNames, isLive, statusNames, typeNames } from "@docs-mcp/core/kernel/config/types.js";

/** A wiki page's `generated` block, or an empty one. */
const generated = (fm: Record<string, unknown>): Record<string, unknown> =>
  fm.generated && typeof fm.generated === "object" ? (fm.generated as Record<string, unknown>) : {};

/** A graph node plus what the board shows that graph.json does not hold. */
export interface VizNode extends GraphNode {
  owners: string[];
  reviewers: string[];
  aliases: string[];
  /** When and by whom a wiki page was derived (OKF `generated`). */
  generated_at?: string;
  generated_by?: string;
  /** Author dates from git, or the filesystem for a file with no committed history. */
  created?: string;
  modified?: string;
  commits: number;
}

export interface VizData {
  built_at: string;
  types: string[];
  /** Every status some type declares, in first-seen config order. */
  statuses: string[];
  statusesByType: Record<string, string[]>;
  /** Statuses each type marks as not live. */
  retiredByType: Record<string, string[]>;
  nodes: VizNode[];
  edges: GraphEdge[];
}

export interface BuildVizDataOptions extends Pick<BuildGraphOptions, "hooks" | "committable"> {
  /** Workspace-relative paths git would commit. Omitted means every document is shown. */
  visible?: ReadonlySet<string>;
}

interface FileHistory {
  created: string;
  modified: string;
  commits: number;
}

/**
 * Author dates per workspace-relative path, from one `git log` over the corpus roots
 * rather than one process per file. Walking newest first, a rename maps the old path
 * onto the current one, so a document moved between folders keeps its creation date.
 * Empty outside a work tree.
 */
function gitHistory(engine: Engine): Map<string, FileHistory> {
  const history = new Map<string, FileHistory>();
  const roots = [engine.sourceRoot, engine.config.roots.wiki].map(p => engine.relativePath(p) || ".");
  let out: string;
  try {
    out = execFileSync(
      "git",
      ["-c", "core.quotePath=false", "log", "-M", "--name-status", "--relative", "--format=%x00%aI", "--", ...roots],
      { cwd: engine.root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
    );
  } catch {
    return history;
  }
  const renamedTo = new Map<string, string>();
  for (const commit of out.split("\0").slice(1)) {
    const [date, ...lines] = commit.split("\n");
    for (const line of lines) {
      const [status, from, to] = line.split("\t");
      if (!from) continue;
      const path = renamedTo.get(to ?? from) ?? to ?? from;
      const h = history.get(path);
      if (h) {
        h.created = date;
        h.commits++;
      } else {
        history.set(path, { created: date, modified: date, commits: 1 });
      }
      if (status.startsWith("R") && to) renamedTo.set(from, path);
    }
  }
  return history;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : [];

/** The one document both pages read. */
export async function buildVizData(engine: Engine, opts: BuildVizDataOptions = {}): Promise<VizData> {
  const graph = await buildGraphCore(engine, { hooks: opts.hooks, committable: opts.committable });
  const history = gitHistory(engine);
  const dropped = new Set<string>();
  const nodes: VizNode[] = [];
  for (const node of Object.values(graph.nodes)) {
    if (opts.visible && !opts.visible.has(node.path)) {
      dropped.add(node.id);
      continue;
    }
    const abs = join(engine.root, node.path);
    let fm: Record<string, unknown> = {};
    try {
      fm = parseFrontmatter(readFileSync(abs, "utf-8")) ?? {};
    } catch {
      /* the graph build just read it; a vanished file shows without these fields */
    }
    let dates: Partial<FileHistory> = history.get(node.path) ?? {};
    if (!dates.modified) {
      try {
        const s = statSync(abs);
        dates = { created: (s.birthtimeMs > 0 ? s.birthtime : s.mtime).toISOString(), modified: s.mtime.toISOString() };
      } catch {
        /* no dates */
      }
    }
    nodes.push({
      ...node,
      owners: strings(fm.owners),
      reviewers: strings(fm.reviewers),
      aliases: strings(fm.aliases),
      generated_at: typeof generated(fm).at === "string" ? String(generated(fm).at) : undefined,
      generated_by: typeof generated(fm).by === "string" ? String(generated(fm).by) : undefined,
      created: dates.created,
      modified: dates.modified,
      commits: dates.commits ?? 0,
    });
  }
  const types = typeNames(engine.config);
  return {
    built_at: graph.meta.built_at,
    types,
    statuses: allStatusNames(engine.config),
    statusesByType: Object.fromEntries(types.map(t => [t, statusNames(engine.config, t)])),
    retiredByType: Object.fromEntries(
      types.map(t => [t, statusNames(engine.config, t).filter(s => !isLive(engine.config, t, s))]),
    ),
    nodes,
    edges: graph.edges.filter(e => !dropped.has(e.source) && !dropped.has(e.target)),
  };
}

/**
 * Map a /files/ request path to the workspace-relative file it may serve, or null.
 * The path must decode cleanly, carry no `..`, `.`, or NUL, and be in `allowed`.
 */
export function servablePath(urlPath: string, allowed: ReadonlySet<string>): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const segments = decoded.split("/").filter(s => s !== "");
  if (segments.some(s => s === ".." || s === ".")) return null;
  const rel = segments.join("/");
  return allowed.has(rel) ? rel : null;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

const ASSET_DIR = new URL("../../viz/", import.meta.url);
const ASSETS = ["index.html", "board.html", "graph-viz.js", "board.js"];

export async function run(args: string[], io: CliIo): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { port: { type: "string", default: "3000" }, config: { type: "string" } },
    strict: true,
    allowPositionals: false,
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`docs-mcp viz: --port must be an integer from 0 to 65535 (got "${values.port}")`);
    return 2;
  }

  let allowed: Set<string>;
  try {
    allowed = gitVisibleFiles(io.cwd);
  } catch {
    console.error(
      "docs-mcp viz: git ls-files failed. The server answers only for files git would commit, so it cannot start outside a git work tree.",
    );
    return 1;
  }

  const engine = createEngineFromDir(io.cwd, { configPath: values.config });
  let data: Buffer;
  try {
    const { registry, committable, warnings } = await loadWorkspaceHooks(engine);
    for (const w of warnings) console.error(`docs-mcp viz: ${w}`);
    data = Buffer.from(JSON.stringify(await buildVizData(engine, { visible: allowed, hooks: registry, committable })));
  } catch (err) {
    console.error(`docs-mcp viz: graph build failed: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  const assets = new Map(ASSETS.map(name => [`/${name}`, readFileSync(new URL(name, ASSET_DIR))]));
  assets.set("/", assets.get("/index.html")!);

  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }
    const urlPath = (req.url ?? "/").split("?")[0].split("#")[0];
    let body: Buffer | null = null;
    let type = "";
    if (urlPath === "/data.json") {
      body = data;
      type = MIME[".json"];
    } else if (assets.has(urlPath)) {
      body = assets.get(urlPath)!;
      type = MIME[extname(urlPath) || ".html"];
    } else if (urlPath.startsWith("/files/")) {
      const rel = servablePath(urlPath.slice("/files".length), allowed);
      // lstat, not stat: a committed symlink publishes the link, not what it points at.
      try {
        if (rel && lstatSync(join(engine.root, rel)).isFile()) {
          body = readFileSync(join(engine.root, rel));
          type = MIME[extname(rel)] ?? "application/octet-stream";
        }
      } catch {
        /* listed at startup, gone since: a 404 like any other */
      }
    }
    if (!body) {
      res.writeHead(404, { "Content-Type": MIME[".txt"] }).end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
  });

  return new Promise(resolve => {
    server.on("error", err => {
      console.error(`docs-mcp viz: ${err.message}`);
      resolve(1);
    });
    server.listen(port, "127.0.0.1", () => {
      const { port: bound } = server.address() as AddressInfo;
      console.log(
        `docs-mcp viz: http://127.0.0.1:${bound}/ (graph) · http://127.0.0.1:${bound}/board.html (board)\n` +
          `docs-mcp viz: serving ${allowed.size} git-visible files under /files/ and the page data; loopback only; Ctrl+C to stop`,
      );
    });
  });
}
