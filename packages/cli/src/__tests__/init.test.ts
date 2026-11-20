import { describe, it, expect, afterAll, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../commands/init.js";

const dirs: string[] = [];
afterAll(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "cli-init-")));
  dirs.push(d);
  return d;
};
vi.spyOn(process.stdout, "write").mockImplementation(() => true);
vi.spyOn(console, "error").mockImplementation(() => {});

describe("wikiphant init", () => {
  it("copies the preset and keeps the files the folder already has", () => {
    const dir = tmp();
    writeFileSync(join(dir, "AGENTS.md"), "# Our rules\n");
    expect(run([], { cwd: dir })).toBe(0);
    expect(existsSync(join(dir, "wikiphant.config.json"))).toBe(true);
    expect(existsSync(join(dir, "templates/initiative/initiative.json"))).toBe(true);
    for (const folder of ["source/initiatives", "source/raw", "source/reports", "wiki", "output/documents"]) {
      expect(existsSync(join(dir, folder)), folder).toBe(true);
    }
    expect(readFileSync(join(dir, "AGENTS.md"), "utf-8")).toBe("# Our rules\n");
  });

  it("refuses a folder that already is a workspace", () => {
    const dir = tmp();
    writeFileSync(join(dir, "wikiphant.config.json"), "{}");
    expect(run([], { cwd: dir })).toBe(1);
    expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
  });
});
