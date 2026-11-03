/**
 * Offline retrieval-quality harness (RFC-KI-0007, Option B).
 *
 * Computes recall@k and MRR for a hand-curated gold set of `query → expected-doc`
 * pairs against the engine's own `search()`. It is a PRIVATE, ADVISORY diagnostic:
 * it must never be wired into any authoring, scaffold, or CI-gating step — a watched
 * retrieval metric pulls authoring toward the metric (the EVID-KI-0014 Goodhart
 * precedent). Its purpose is to (a) baseline recall, (b) measure whether a change
 * such as aliases (RFC-KI-0007) actually moves it, and (c) supply the
 * demonstrated-failure evidence any semantic-search escalation must clear first.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

const GoldCaseSchema = z.object({
  /** The query a consumer would type. */
  query: z.string().min(1),
  /** Document ids that SHOULD be retrieved for this query. */
  expected: z.array(z.string()).min(1),
  /** Optional native filters to pass through to search(). */
  initiative: z.string().optional(),
  docType: z.string().optional(),
  provenance: z.string().optional(),
  /** Per-case override of the cutoff k. */
  k: z.number().int().positive().optional(),
});

export const GoldSetSchema = z.array(GoldCaseSchema);
export type GoldCase = z.infer<typeof GoldCaseSchema>;

export interface PerQueryResult {
  query: string;
  expected: string[];
  /** Retrieved ids in rank order, truncated to k. */
  retrieved: string[];
  /** Expected ids found within the top-k. */
  hits: string[];
  /** |hits| / |expected|. */
  recall: number;
  /** 1 / rank of the first expected hit; 0 if none in the top-k. */
  reciprocalRank: number;
}

export interface RecallReport {
  k: number;
  caseCount: number;
  /** Mean per-query recall. */
  recallAtK: number;
  /** Mean reciprocal rank. */
  mrr: number;
  perQuery: PerQueryResult[];
}

/** Minimal shape the harness needs from a search backend — just ranked ids. */
export type SearchFn = (
  query: string,
  opts: { initiative?: string; docType?: string; provenance?: string; limit: number },
) => Promise<Array<{ id: string }>>;

/** Parse and validate a gold-set JSON file. Throws on malformed input. */
export function loadGoldSet(path: string): GoldCase[] {
  const raw = readFileSync(path, "utf-8");
  return GoldSetSchema.parse(JSON.parse(raw));
}

/**
 * Run every gold case through `searchFn` and aggregate recall@k and MRR.
 * Pure over its inputs (no I/O), so it is fully unit-testable with a stub backend.
 */
export async function computeRecall(goldSet: GoldCase[], searchFn: SearchFn, defaultK = 10): Promise<RecallReport> {
  const perQuery: PerQueryResult[] = [];

  for (const c of goldSet) {
    const k = c.k ?? defaultK;
    const results = await searchFn(c.query, {
      initiative: c.initiative,
      docType: c.docType,
      provenance: c.provenance,
      limit: k,
    });
    const retrieved = results.slice(0, k).map(r => r.id);
    const expectedSet = new Set(c.expected);
    const hits = c.expected.filter(id => retrieved.includes(id));
    const recall = c.expected.length ? hits.length / c.expected.length : 0;

    let reciprocalRank = 0;
    for (let i = 0; i < retrieved.length; i++) {
      if (expectedSet.has(retrieved[i])) {
        reciprocalRank = 1 / (i + 1);
        break;
      }
    }

    perQuery.push({ query: c.query, expected: c.expected, retrieved, hits, recall, reciprocalRank });
  }

  const caseCount = perQuery.length;
  const mean = (sel: (p: PerQueryResult) => number): number =>
    caseCount ? perQuery.reduce((s, p) => s + sel(p), 0) / caseCount : 0;

  return {
    k: defaultK,
    caseCount,
    recallAtK: mean(p => p.recall),
    mrr: mean(p => p.reciprocalRank),
    perQuery,
  };
}

/** Render a human-readable report. */
export function formatReport(r: RecallReport): string {
  const lines: string[] = [];
  lines.push(`Recall@${r.k} eval — ${r.caseCount} queries`);
  lines.push(`  recall@${r.k}: ${(r.recallAtK * 100).toFixed(1)}%`);
  lines.push(`  MRR:        ${r.mrr.toFixed(3)}`);
  lines.push("");
  for (const p of r.perQuery) {
    const status = p.recall === 1 ? "✓" : p.recall === 0 ? "✗" : "~";
    lines.push(
      `  ${status} "${p.query}" — recall ${(p.recall * 100).toFixed(0)}% (${p.hits.length}/${p.expected.length}), rr ${p.reciprocalRank.toFixed(2)}`,
    );
    const misses = p.expected.filter(id => !p.hits.includes(id));
    if (misses.length) lines.push(`      missed: ${misses.join(", ")}`);
  }
  return lines.join("\n");
}
