import { describe, it, expect, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitLastChanged, gitUncommitted, uncommittedFiles } from "../git.js";

const dirs: string[] = [];
afterAll(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "host-git-")));
  dirs.push(d);
  return d;
};

describe("uncommittedFiles", () => {
  it("lists each file of a new folder, not the folder", () => {
    const root = tmp();
    execFileSync("git", ["init", "-q"], { cwd: root });
    mkdirSync(join(root, "wiki", "rules"), { recursive: true });
    writeFileSync(join(root, "wiki", "rules", "a.md"), "a\n");
    expect(uncommittedFiles(root)).toEqual({ files: ["wiki/rules/a.md"] });
  });
});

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

  it("skips the commits in .git-blame-ignore-revs, following the renames they make", () => {
    const root = tmp();
    mkdirSync(join(root, "source", "old"), { recursive: true });
    const body = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n");
    writeFileSync(join(root, "source", "old", "a.md"), `${body}\n`);
    const git = (date: string, ...args: string[]) =>
      execFileSync("git", ["-c", "user.name=Example", "-c", "user.email=example@example.com", ...args], {
        cwd: root,
        env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
        encoding: "utf8",
      });
    git("2026-05-06T07:08:09+00:00", "init", "-q");
    git("2026-05-06T07:08:09+00:00", "add", ".");
    git("2026-05-06T07:08:09+00:00", "commit", "-qm", "write");
    renameSync(join(root, "source", "old", "a.md"), join(root, "source", "a.md"));
    writeFileSync(join(root, "source", "a.md"), `${body}\nmigrated\n`);
    git("2026-11-04T10:00:00+00:00", "add", "-A");
    git("2026-11-04T10:00:00+00:00", "commit", "-qm", "migrate");
    const path = join("source", "a.md");
    expect(Date.parse(gitLastChanged(root, () => ["source"])(path)!)).toBe(Date.parse("2026-11-04T10:00:00Z"));

    writeFileSync(
      join(root, ".git-blame-ignore-revs"),
      `# wikiphant migrate\n${git("2026-11-04T10:00:00+00:00", "rev-parse", "HEAD")}`,
    );
    expect(Date.parse(gitLastChanged(root, () => ["source"])(path)!)).toBe(Date.parse("2026-05-06T07:08:09Z"));
  });

  it("knows nothing outside a work tree", () => {
    expect(gitLastChanged(tmp(), () => ["."])("a.md")).toBeUndefined();
  });
});

describe("gitUncommitted", () => {
  it("is true for a modified file and for a file in an untracked folder, false for a clean one", () => {
    const root = tmp();
    mkdirSync(join(root, "source"));
    writeFileSync(join(root, "source", "clean.md"), "a\n");
    writeFileSync(join(root, "source", "edited.md"), "a\n");
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    git("init", "-q");
    git("add", ".");
    git("-c", "user.name=Example", "-c", "user.email=example@example.com", "commit", "-qm", "a");
    writeFileSync(join(root, "source", "edited.md"), "b\n");
    mkdirSync(join(root, "source", "new"));
    writeFileSync(join(root, "source", "new", "x.md"), "x\n");

    const uncommitted = gitUncommitted(root);
    expect(uncommitted(join("source", "clean.md"))).toBe(false);
    expect(uncommitted(join("source", "edited.md"))).toBe(true);
    expect(uncommitted(join("source", "new", "x.md"))).toBe(true);
  });
});
