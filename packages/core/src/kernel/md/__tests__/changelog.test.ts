import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { appendChangelog } from "../changelog.js";

// appendChangelog appends "- <date> — <msg>" entries to an initiative's
// changelog.md. Entry separator is an em-dash (U+2014). The file MUST already
// exist; the slug MUST be a known initiative directory.

const SLUG = "my-initiative";
const EM_DASH = "—";

let ws: TempWorkspace;

/** Absolute path to the initiative changelog inside the temp workspace. */
function changelogFile(slug = SLUG): string {
  return join(ws.sourceRoot, slug, "changelog.md");
}

function read(slug = SLUG): string {
  return readFileSync(changelogFile(slug), "utf-8");
}

beforeEach(() => {
  ws = new TempWorkspace();
  ws.addInitiative(SLUG, { adr_prefix: "ADR-PROJ" });
});

afterEach(() => {
  ws.cleanup();
});

describe("appendChangelog — happy path with an Unreleased section", () => {
  const seed = "# Changelog\n\n## Unreleased\n\n## History\n";

  it("inserts a dated entry at the top of the Unreleased section", async () => {
    ws.writeRaw(changelogFile(), seed);
    await appendChangelog(ws.engine, SLUG, "created ADR-PROJ-0001", { date: "2026-07-08" });

    const content = read();
    expect(content).toContain(`- 2026-07-08 ${EM_DASH} created ADR-PROJ-0001`);
    // Entry sits inside the Unreleased block, before History.
    const unreleasedIdx = content.indexOf("## Unreleased");
    const entryIdx = content.indexOf("- 2026-07-08");
    const historyIdx = content.indexOf("## History");
    expect(entryIdx).toBeGreaterThan(unreleasedIdx);
    expect(entryIdx).toBeLessThan(historyIdx);
  });

  it("returns the resolved changelog path", async () => {
    ws.writeRaw(changelogFile(), seed);
    const returned = await appendChangelog(ws.engine, SLUG, "a change", { date: "2026-07-08" });
    expect(returned).toBe(changelogFile());
  });

  it("uses today() when no date option is given", async () => {
    ws.writeRaw(changelogFile(), seed);
    await appendChangelog(ws.engine, SLUG, "no explicit date");

    const content = read();
    expect(content).toMatch(new RegExp(`- \\d{4}-\\d{2}-\\d{2} ${EM_DASH} no explicit date`));
  });

  it("prepends newer entries above older ones (newest first)", async () => {
    ws.writeRaw(changelogFile(), seed);
    await appendChangelog(ws.engine, SLUG, "older entry", { date: "2026-07-01" });
    await appendChangelog(ws.engine, SLUG, "newer entry", { date: "2026-07-08" });

    const content = read();
    const newerIdx = content.indexOf("newer entry");
    const olderIdx = content.indexOf("older entry");
    expect(newerIdx).toBeGreaterThan(-1);
    expect(olderIdx).toBeGreaterThan(-1);
    // The most recently appended entry appears first.
    expect(newerIdx).toBeLessThan(olderIdx);
  });

  it("does not disturb the History section", async () => {
    const withHistory = "# Changelog\n\n## Unreleased\n\n## History\n\n- 2026-01-01 " + EM_DASH + " initial import\n";
    ws.writeRaw(changelogFile(), withHistory);
    await appendChangelog(ws.engine, SLUG, "fresh change", { date: "2026-07-08" });

    const content = read();
    expect(content).toContain(`- 2026-01-01 ${EM_DASH} initial import`);
    expect(content).toContain(`- 2026-07-08 ${EM_DASH} fresh change`);
  });
});

describe("appendChangelog — no Unreleased section", () => {
  it("creates an Unreleased section after the header block", async () => {
    ws.writeRaw(changelogFile(), "# Changelog\n\nSome intro prose.\n");
    await appendChangelog(ws.engine, SLUG, "bootstrap", { date: "2026-07-08" });

    const content = read();
    expect(content).toContain("## Unreleased");
    const unreleasedIdx = content.indexOf("## Unreleased");
    const entryIdx = content.indexOf(`- 2026-07-08 ${EM_DASH} bootstrap`);
    const introIdx = content.indexOf("Some intro prose.");
    // Unreleased + entry are inserted after the header, before the original prose.
    expect(unreleasedIdx).toBeGreaterThan(content.indexOf("# Changelog"));
    expect(entryIdx).toBeGreaterThan(unreleasedIdx);
    expect(entryIdx).toBeLessThan(introIdx);
  });

  it("appends an Unreleased section when the file has no blank-line break", async () => {
    // No "\n\n" anywhere → the final fallback branch runs.
    ws.writeRaw(changelogFile(), "# Changelog");
    await appendChangelog(ws.engine, SLUG, "only line", { date: "2026-07-08" });

    const content = read();
    expect(content).toBe(`# Changelog\n\n## Unreleased\n- 2026-07-08 ${EM_DASH} only line\n`);
  });
});

describe("appendChangelog — error cases", () => {
  it("throws for an unknown initiative slug", async () => {
    await expect(appendChangelog(ws.engine, "no-such-initiative", "x")).rejects.toThrow(/Unknown initiative/);
  });

  it("names the known initiatives in the unknown-slug error", async () => {
    await expect(appendChangelog(ws.engine, "ghost", "x")).rejects.toThrow(new RegExp(SLUG));
  });

  it("throws when the changelog file does not exist", async () => {
    // Initiative exists (from beforeEach) but no changelog.md was written.
    await expect(appendChangelog(ws.engine, SLUG, "x")).rejects.toThrow(/Changelog not found/);
  });
});
