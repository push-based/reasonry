import { describe, it, expect, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitLastChanged } from "../git.js";

const dirs: string[] = [];
afterAll(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "host-git-")));
  dirs.push(d);
  return d;
};

describe("gitLastChanged", () => {
  it("answers the author date of the file's last commit, by path relative to the root", () => {
    const root = tmp();
    mkdirSync(join(root, "source"));
    writeFileSync(join(root, "source", "a.md"), "a\n");
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: root,
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: "2026-05-06T07:08:09+00:00",
          GIT_COMMITTER_DATE: "2026-05-06T07:08:09+00:00",
        },
        stdio: "ignore",
      });
    git("init", "-q");
    git("add", ".");
    git("-c", "user.name=Example", "-c", "user.email=example@example.com", "commit", "-qm", "a");
    const lastChanged = gitLastChanged(root, () => ["source"]);
    expect(Date.parse(lastChanged(join("source", "a.md"))!)).toBe(Date.parse("2026-05-06T07:08:09Z"));
    expect(lastChanged(join("source", "missing.md"))).toBeUndefined();
  });

  it("knows nothing outside a work tree", () => {
    expect(gitLastChanged(tmp(), () => ["."])("a.md")).toBeUndefined();
  });
});
