/**
 * The `pnpm check` path end to end: `tsx scripts/check.ts` in a workspace, as
 * `pnpm run check` runs it before a commit. The only test that proves the
 * shim, the dispatcher, and the exit status together in a real process.
 */
import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";

const REPO = resolve(import.meta.dirname, "..", "..");
const TSX = join(REPO, "node_modules", ".bin", "tsx");
const CHECK = join(REPO, "scripts", "check.ts");

let ws: TempWorkspace;
beforeAll(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x"] });
  ws.writeSource("my-initiative/decisions/DEC-PROJ-0001.md", {
    doc_type: "decision",
    id: "DEC-PROJ-0001",
    title: "Alpha",
    status: "accepted",
    initiative: "my-initiative",
    date: "2026-01-01",
    tags: ["topic/x"],
    owners: ["x"],
    reviewers: ["y"],
    links: [],
  });
});
afterAll(() => ws.cleanup());

describe("scripts/check.ts shim", () => {
  it("runs the check command against the cwd and exits with its status", () => {
    const r = spawnSync(TSX, ["-C", "@push-based/wikiphant-source", CHECK], {
      cwd: ws.root,
      encoding: "utf-8",
      timeout: 60_000,
    });
    expect(r.stdout).toContain("  [ ok ] source      0 error(s), 0 warning(s)");
    expect(r.stdout).toContain("PASSED — 0 error(s), 0 warning(s)");
    expect(r.status).toBe(0);

    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Bad",
      status: "nope",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
      owners: ["x"],
      reviewers: ["y"],
      links: [],
    });
    const bad = spawnSync(TSX, ["-C", "@push-based/wikiphant-source", CHECK], {
      cwd: ws.root,
      encoding: "utf-8",
      timeout: 60_000,
    });
    expect(bad.stdout).toContain("FAILED — 1 error(s)");
    expect(bad.status).toBe(1);
  });
});
