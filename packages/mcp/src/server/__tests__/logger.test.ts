import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createLogger, Logger, resolveGitUser, withLogging, type LogEntry } from "../logger.js";
import type { ToolDef, ToolResult } from "../../tool-types.js";

// ── Helpers ───────────────────────────────────────────────────────────────

/** Build a LogEntry with sensible defaults, overridable per test. */
function makeEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    timestamp: "2026-07-08T12:34:56.000Z",
    user: "Ada Lovelace",
    tool: "some_tool",
    input: { a: 1 },
    durationMs: 12,
    resultSummary: "ok",
    isError: false,
    ...overrides,
  };
}

/** List the .jsonl file names present in a logs dir (empty array if dir absent). */
function logFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => f.endsWith(".jsonl"))
    .sort();
}

/** Read + parse every JSONL line across all log files in a dir. */
function readLines(dir: string): LogEntry[] {
  return logFiles(dir).flatMap(f =>
    readFileSync(join(dir, f), "utf-8")
      .split("\n")
      .filter(l => l.length > 0)
      .map(l => JSON.parse(l) as LogEntry),
  );
}

function textResult(text: string, isError = false): ToolResult {
  return { content: [{ type: "text", text }], isError };
}

// ── Suite setup: a fresh temp dir per test ──────────────────────────────────

let baseDir: string;

beforeEach(() => {
  baseDir = mkdtempSync(join(tmpdir(), "logger-test-"));
});

afterEach(() => {
  rmSync(baseDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// ── Logger.log() ────────────────────────────────────────────────────────────

describe("Logger.log", () => {
  it("appends one JSON line to <date>-<userSlug>.jsonl with the entry fields", () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada Lovelace");
    const entry = makeEntry({ timestamp: "2026-07-08T09:00:00.000Z" });

    logger.log(entry);

    // Filename: date from entry.timestamp (first 10 chars) + slug of constructor user.
    expect(logFiles(logsDir)).toEqual(["2026-07-08-ada-lovelace.jsonl"]);

    const lines = readLines(logsDir);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual(entry);
    expect(lines[0].timestamp).toBe("2026-07-08T09:00:00.000Z");
    expect(lines[0].user).toBe("Ada Lovelace");
    expect(lines[0].tool).toBe("some_tool");
    expect(lines[0].durationMs).toBe(12);
    expect(lines[0].isError).toBe(false);
  });

  it("creates the logs dir if it does not exist", () => {
    const logsDir = join(baseDir, "nested", "does", "not", "exist");
    expect(existsSync(logsDir)).toBe(false);

    new Logger(logsDir, "Ada").log(makeEntry());

    expect(existsSync(logsDir)).toBe(true);
    expect(logFiles(logsDir)).toHaveLength(1);
  });

  it("appends multiple lines across multiple calls to the same file", () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada");

    logger.log(makeEntry({ tool: "t1", timestamp: "2026-07-08T01:00:00.000Z" }));
    logger.log(makeEntry({ tool: "t2", timestamp: "2026-07-08T02:00:00.000Z" }));
    logger.log(makeEntry({ tool: "t3", timestamp: "2026-07-08T03:00:00.000Z" }));

    // Same date + same user => one file, three lines.
    expect(logFiles(logsDir)).toEqual(["2026-07-08-ada.jsonl"]);
    const lines = readLines(logsDir);
    expect(lines.map(l => l.tool)).toEqual(["t1", "t2", "t3"]);
  });

  it("splits into separate files per date (date taken from entry.timestamp)", () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada");

    logger.log(makeEntry({ timestamp: "2026-07-08T23:59:59.000Z" }));
    logger.log(makeEntry({ timestamp: "2026-07-09T00:00:01.000Z" }));

    expect(logFiles(logsDir)).toEqual(["2026-07-08-ada.jsonl", "2026-07-09-ada.jsonl"]);
  });

  it("slugifies the user: lowercases, collapses non-alphanumerics to '-', trims edges", () => {
    const logsDir = join(baseDir, "logs");
    // "  John Q. Doe!! " -> lowercase -> collapse [^a-z0-9]+ to '-' -> trim leading/trailing '-'
    new Logger(logsDir, "  John Q. Doe!! ").log(makeEntry({ timestamp: "2026-07-08T00:00:00.000Z" }));

    expect(logFiles(logsDir)).toEqual(["2026-07-08-john-q-doe.jsonl"]);
  });

  it("falls back to 'unknown' when the user is empty", () => {
    const logsDir = join(baseDir, "logs");
    new Logger(logsDir, "").log(makeEntry({ timestamp: "2026-07-08T00:00:00.000Z" }));

    expect(logFiles(logsDir)).toEqual(["2026-07-08-unknown.jsonl"]);
  });

  it("falls back to 'unknown' when the user is only non-alphanumeric characters", () => {
    const logsDir = join(baseDir, "logs");
    new Logger(logsDir, "!!!___###").log(makeEntry({ timestamp: "2026-07-08T00:00:00.000Z" }));

    expect(logFiles(logsDir)).toEqual(["2026-07-08-unknown.jsonl"]);
  });

  it("derives the filename slug from the constructor user, not entry.user", () => {
    // Observed behaviour: log() slugifies this.user for the filename, but writes
    // whatever entry.user holds into the JSON payload — the two can diverge when
    // log() is called with a hand-built entry.
    const logsDir = join(baseDir, "logs");
    new Logger(logsDir, "Ada").log(makeEntry({ user: "someone-else", timestamp: "2026-07-08T00:00:00.000Z" }));

    expect(logFiles(logsDir)).toEqual(["2026-07-08-ada.jsonl"]);
    expect(readLines(logsDir)[0].user).toBe("someone-else");
  });

  it("never throws and reports to stderr when the write fails", () => {
    // Make mkdir fail: a regular file sits where a directory parent is expected.
    const filePath = join(baseDir, "iamafile");
    writeFileSync(filePath, "x");
    const logsDir = join(filePath, "sub"); // parent is a file -> ENOTDIR on mkdir

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => new Logger(logsDir, "Ada").log(makeEntry())).not.toThrow();
    expect(errSpy).toHaveBeenCalledWith("[docs-mcp-external] logging failed:", expect.anything());
    expect(existsSync(logsDir)).toBe(false);
  });
});

// ── Logger.entry() ──────────────────────────────────────────────────────────

describe("Logger.entry", () => {
  it("builds an entry with an ISO timestamp, constructor user, and passed fields", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    const before = Date.now();
    const e = logger.entry("mytool", { x: 5 }, 42, textResult("done"), false);
    const after = Date.now();

    expect(e.tool).toBe("mytool");
    expect(e.input).toEqual({ x: 5 });
    expect(e.durationMs).toBe(42);
    expect(e.user).toBe("Ada");
    expect(e.isError).toBe(false);
    expect(e.resultSummary).toBe("done");
    // timestamp is a valid ISO string produced during the call.
    expect(e.timestamp).toBe(new Date(e.timestamp).toISOString());
    const ts = Date.parse(e.timestamp);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });

  it("uses '(empty)' as resultSummary when result is null", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    expect(logger.entry("t", {}, 1, null, true).resultSummary).toBe("(empty)");
  });

  it("uses '(empty)' when result has no text content", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    const empty: ToolResult = { content: [] };
    expect(logger.entry("t", {}, 1, empty, false).resultSummary).toBe("(empty)");
  });

  it("passes short result text through untruncated", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    const e = logger.entry("t", {}, 1, textResult("short text"), false);
    expect(e.resultSummary).toBe("short text");
  });

  it("truncates result text longer than 200 chars to 200 chars", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    const long = "x".repeat(500);
    const e = logger.entry("t", {}, 1, textResult(long), false);
    expect(e.resultSummary).toHaveLength(200);
    expect(e.resultSummary).toBe("x".repeat(200));
  });

  it("keeps result text of exactly 200 chars intact", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    const exact = "y".repeat(200);
    expect(logger.entry("t", {}, 1, textResult(exact), false).resultSummary).toBe(exact);
  });

  it("carries through the isError flag it is given", () => {
    const logger = new Logger(join(baseDir, "logs"), "Ada");
    expect(logger.entry("t", {}, 1, textResult("boom", true), true).isError).toBe(true);
  });
});

// ── createLogger() ──────────────────────────────────────────────────────────

describe("createLogger", () => {
  it("returns a Logger instance that writes when logged to", () => {
    const logsDir = join(baseDir, "logs");
    const logger = createLogger(logsDir, "Ada");
    expect(logger).toBeInstanceOf(Logger);

    logger.log(logger.entry("t", { k: "v" }, 3, textResult("r"), false));
    const lines = readLines(logsDir);
    expect(lines).toHaveLength(1);
    expect(lines[0].tool).toBe("t");
    expect(lines[0].input).toEqual({ k: "v" });
  });
});

// ── resolveGitUser() ────────────────────────────────────────────────────────

describe("resolveGitUser", () => {
  it("returns a non-empty string", () => {
    const user = resolveGitUser();
    expect(typeof user).toBe("string");
    expect(user.length).toBeGreaterThan(0);
  });
});

// ── withLogging() ─────────────────────────────────────────────────────────

describe("withLogging", () => {
  function baseTool(handler: ToolDef["handler"]): ToolDef {
    return {
      name: "demo_tool",
      description: "a demo tool",
      schema: {},
      handler,
    };
  }

  it("preserves the tool's non-handler fields and returns the handler's result", async () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada");
    const result = textResult("hello");
    const wrapped = withLogging(logger)(baseTool(async () => result));

    expect(wrapped.name).toBe("demo_tool");
    expect(wrapped.description).toBe("a demo tool");
    expect(wrapped.schema).toEqual({});

    const returned = await wrapped.handler({ q: 1 });
    expect(returned).toBe(result); // exact same object, not a copy
  });

  it("logs a success entry (isError false) with input, tool name, and durationMs", async () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada");
    const wrapped = withLogging(logger)(baseTool(async () => textResult("output text")));

    await wrapped.handler({ query: "abc" });

    const lines = readLines(logsDir);
    expect(lines).toHaveLength(1);
    expect(lines[0].tool).toBe("demo_tool");
    expect(lines[0].input).toEqual({ query: "abc" });
    expect(lines[0].isError).toBe(false);
    expect(lines[0].resultSummary).toBe("output text");
    expect(typeof lines[0].durationMs).toBe("number");
    expect(lines[0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it("logs isError true when the handler returns a result with isError set", async () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada");
    const errResult = textResult("failure detail", true);
    const wrapped = withLogging(logger)(baseTool(async () => errResult));

    const returned = await wrapped.handler({});
    expect(returned).toBe(errResult); // error results are still returned, not thrown

    const lines = readLines(logsDir);
    expect(lines).toHaveLength(1);
    expect(lines[0].isError).toBe(true);
    expect(lines[0].resultSummary).toBe("failure detail");
  });

  it("re-throws when the handler throws, and logs an error entry with '(empty)' summary", async () => {
    const logsDir = join(baseDir, "logs");
    const logger = new Logger(logsDir, "Ada");
    const boom = new Error("kaboom");
    const wrapped = withLogging(logger)(
      baseTool(async () => {
        throw boom;
      }),
    );

    await expect(wrapped.handler({ p: true })).rejects.toBe(boom);

    const lines = readLines(logsDir);
    expect(lines).toHaveLength(1);
    expect(lines[0].isError).toBe(true);
    expect(lines[0].tool).toBe("demo_tool");
    expect(lines[0].input).toEqual({ p: true });
    // On throw, result is null so summary is the empty sentinel.
    expect(lines[0].resultSummary).toBe("(empty)");
    expect(typeof lines[0].durationMs).toBe("number");
    expect(lines[0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it("does not disturb tool behaviour when logging itself fails", async () => {
    // logsDir parent is a file -> every log() write fails internally but is swallowed.
    const filePath = join(baseDir, "blocker");
    writeFileSync(filePath, "x");
    const logsDir = join(filePath, "sub");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const logger = new Logger(logsDir, "Ada");
    const result = textResult("still works");
    const wrapped = withLogging(logger)(baseTool(async () => result));

    const returned = await wrapped.handler({});
    expect(returned).toBe(result);
    expect(logFiles(logsDir)).toHaveLength(0);
    expect(errSpy).toHaveBeenCalled();
  });
});
