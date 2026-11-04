/**
 * The file view a migration works on: the workspace on disk with every planned change
 * laid over it. Steps read through the overlay, so each step sees what the steps before
 * it planned, and a dry run writes nothing. `flush()` applies the overlay to disk.
 *
 * The view reads files directly, never through an engine: an engine refuses to load a
 * workspace whose contract a migration still has to bring up to date.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export interface FileChange {
  step: string;
  action: "write" | "delete" | "move";
  /** Workspace-relative path, with forward slashes. */
  path: string;
  /** Target of a move. */
  to?: string;
  summary: string;
}

const norm = (p: string) => p.split("\\").join("/");

export class MigrationFiles {
  /** Planned content by path; null marks a planned delete. */
  private readonly overlay = new Map<string, string | null>();
  readonly changes: FileChange[] = [];
  /** The step whose changes are being recorded, set by the runner. */
  step = "";

  constructor(readonly root: string) {}

  read(path: string): string | null {
    const rel = norm(path);
    if (this.overlay.has(rel)) return this.overlay.get(rel) ?? null;
    const abs = join(this.root, rel);
    return existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs, "utf-8") : null;
  }

  exists(path: string): boolean {
    return this.read(path) !== null;
  }

  /** Every file under a directory, recursively, as workspace-relative paths, sorted. */
  list(dir = ""): string[] {
    const prefix = dir ? `${norm(dir).replace(/\/$/, "")}/` : "";
    const out = new Set<string>();
    const walk = (abs: string) => {
      if (!existsSync(abs)) return;
      for (const entry of readdirSync(abs, { withFileTypes: true })) {
        const full = join(abs, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules" && entry.name !== ".git") walk(full);
        } else out.add(norm(relative(this.root, full)));
      }
    };
    walk(join(this.root, prefix));
    for (const [rel, content] of this.overlay) {
      if (!rel.startsWith(prefix)) continue;
      if (content === null) out.delete(rel);
      else out.add(rel);
    }
    return [...out].sort();
  }

  write(path: string, content: string, summary: string): void {
    const rel = norm(path);
    if (this.read(rel) === content) return;
    this.overlay.set(rel, content);
    this.changes.push({ step: this.step, action: "write", path: rel, summary });
  }

  remove(path: string, summary: string): void {
    const rel = norm(path);
    if (!this.exists(rel)) return;
    this.overlay.set(rel, null);
    this.changes.push({ step: this.step, action: "delete", path: rel, summary });
  }

  move(from: string, to: string, summary: string): void {
    const src = norm(from);
    const dst = norm(to);
    const content = this.read(src);
    if (content === null || src === dst) return;
    this.overlay.set(dst, content);
    this.overlay.set(src, null);
    this.changes.push({ step: this.step, action: "move", path: src, to: dst, summary });
  }

  /** Apply every planned change to disk. A folder a delete or move empties goes too. */
  flush(): void {
    for (const [rel, content] of this.overlay) {
      const abs = join(this.root, rel);
      if (content === null) {
        rmSync(abs, { force: true });
        this.removeEmptyParents(dirname(abs));
      } else {
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, content);
      }
    }
    this.overlay.clear();
  }

  private removeEmptyParents(dir: string): void {
    while (dir.startsWith(this.root) && dir !== this.root && existsSync(dir) && readdirSync(dir).length === 0) {
      rmdirSync(dir);
      dir = dirname(dir);
    }
  }
}
