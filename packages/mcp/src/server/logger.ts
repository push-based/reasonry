/**
 * Telemetry logger for external MCP tool calls.
 *
 * Appends one JSONL line per call to `logs/YYYY-MM-DD.jsonl`.
 * All I/O uses Node.js built-ins only. Logging failures are sent
 * to stderr and never thrown — tool behaviour is never affected.
 */

import { execSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import type { ToolDef, ToolResult } from "../tool-types.js";

// ── Log entry schema ────────────────────────────────────────────────────────

export interface LogEntry {
  timestamp: string;
  user: string;
  tool: string;
  input: Record<string, unknown>;
  durationMs: number;
  resultSummary: string;
  isError: boolean;
}

// ── Git user resolution ─────────────────────────────────────────────────────

/**
 * Resolve `git config user.name` synchronously.
 * Returns `"unknown"` if git is unavailable or user.name is unset.
 * Intended to be called once at startup.
 */
export function resolveGitUser(): string {
  try {
    const name = execSync("git config user.name", {
      encoding: "utf-8",
      timeout: 5_000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return name || "unknown";
  } catch {
    return "unknown";
  }
}

// ── Logger ──────────────────────────────────────────────────────────────────

export class Logger {
  private dirReady = false;

  constructor(
    private readonly logsDir: string,
    private readonly user: string,
  ) {}

  log(entry: LogEntry): void {
    try {
      if (!this.dirReady) {
        mkdirSync(this.logsDir, { recursive: true });
        this.dirReady = true;
      }

      const date = entry.timestamp.slice(0, 10); // YYYY-MM-DD
      const userSlug =
        this.user
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "unknown";
      const file = join(this.logsDir, `${date}-${userSlug}.jsonl`);
      appendFileSync(file, JSON.stringify(entry) + "\n");
    } catch (err) {
      console.error("[docs-mcp-external] logging failed:", err);
    }
  }

  /** Build a LogEntry from call context. */
  entry(
    tool: string,
    input: Record<string, unknown>,
    durationMs: number,
    result: ToolResult | null,
    isError: boolean,
  ): LogEntry {
    let resultSummary = "(empty)";
    if (result?.content?.[0]?.text) {
      const text = result.content[0].text;
      resultSummary = text.length > 200 ? text.slice(0, 200) : text;
    }

    return {
      timestamp: new Date().toISOString(),
      user: this.user,
      tool,
      input,
      durationMs,
      resultSummary,
      isError,
    };
  }
}

// ── Factory ─────────────────────────────────────────────────────────────────

export function createLogger(logsDir: string, user: string): Logger {
  return new Logger(logsDir, user);
}

// ── Handler decorator ───────────────────────────────────────────────────────

/**
 * Wraps a `ToolDef` handler with telemetry logging.
 * The original tool's behaviour, return value, and error propagation
 * are preserved exactly. Logging failures are swallowed.
 */
export function withLogging(logger: Logger): (tool: ToolDef) => ToolDef {
  return (tool: ToolDef): ToolDef => ({
    ...tool,
    handler: async (args: Record<string, unknown>): Promise<ToolResult> => {
      const start = Date.now();
      let result: ToolResult;
      let isError = false;

      try {
        result = await tool.handler(args);
        isError = result.isError === true;
      } catch (err) {
        isError = true;
        const durationMs = Date.now() - start;
        try {
          logger.log(logger.entry(tool.name, args, durationMs, null, true));
        } catch {
          /* swallow */
        }
        throw err;
      }

      const durationMs = Date.now() - start;
      try {
        logger.log(logger.entry(tool.name, args, durationMs, result, isError));
      } catch {
        /* swallow */
      }

      return result;
    },
  });
}
