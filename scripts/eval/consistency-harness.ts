/**
 * Offline scoring harness for the `document-self-consistency-reader` (RFC-KI-0022).
 *
 * The reader has been run and its findings acted on, but nothing has ever measured it.
 * `EVID-KI-0029` records 43 defects across nine passes and states plainly what those
 * numbers cannot support: there is **no baseline** to compare 43 against, **one model
 * tier** ran throughout so OQ1 is untouched, and **every dispatch was richly briefed**
 * so the bare dispatch the skills actually ship was never run. All three gaps have the
 * same root cause — no known-defective input with an answer key. This supplies one.
 *
 * What it measures, which a live replay cannot:
 *   - **recall per class** — which of the seven the reader actually reaches;
 *   - **behaviour-changing recall** — the subset the callers gate on;
 *   - **false positives on deliberately held tensions** — the risk `RFC-KI-0022` rates
 *     High and no run has ever quantified, because a live corpus offers no labelled
 *     controls;
 *   - **arm comparison** — bare brief versus named-checks brief, and tier versus tier,
 *     over identical input.
 *
 * Like the recall harness beside it this is **private and advisory**. Do not wire it
 * into authoring, scaffolding, or CI: a watched quality metric pulls the thing being
 * measured toward the metric.
 *
 * Scoring is pure over its inputs. The dispatching is not — a sub-agent cannot be
 * invoked from a node process — so `run-consistency.ts` prints the dispatches and
 * scores the envelopes handed back. See README.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

// ── Gold set ────────────────────────────────────────────────────────────────

export const CLASSES = [
  "enumeration_integrity",
  "set_collision",
  "term_drift",
  "scope_overstatement",
  "orphaned_promise",
  "frontmatter_body_agreement",
  "applicability",
] as const;

const PlantedDefectSchema = z.object({
  /** Stable handle used in reports, e.g. "adr-competing-test-sets". */
  id: z.string().min(1),
  class: z.enum(CLASSES),
  /** A distinctive string from the fixture — a heading or phrase the reader must cite. */
  marker: z.string().min(1),
  /** Whether a reader acting on this would behave differently. Callers gate on these. */
  changes_behaviour: z.boolean(),
  /** Why this is a defect and not a held tension. Documentation, not scored. */
  note: z.string().optional(),
  /** True when `validate --target source` also reports it — measures linter overlap. */
  also_mechanical: z.boolean().optional().default(false),
});

const NegativeControlSchema = z.object({
  id: z.string().min(1),
  marker: z.string().min(1),
  /** Why this contrast is the document working, not failing. */
  why: z.string().min(1),
});

const GoldDocSchema = z.object({
  /** Fixture path, relative to the repo root. */
  file: z.string().min(1),
  doc_kind: z.enum(["source", "wiki"]).default("source"),
  /** Classes the dispatch should request. Omit `applicability` unless testing it. */
  classes: z.array(z.enum(CLASSES)).min(1),
  /** Checks to name in the `named` arm only. The `bare` arm sends none. */
  named_checks: z.array(z.string()).default([]),
  planted: z.array(PlantedDefectSchema).min(1),
  controls: z.array(NegativeControlSchema).default([]),
});

export const ConsistencyGoldSetSchema = z.array(GoldDocSchema);
export type GoldDoc = z.infer<typeof GoldDocSchema>;
export type PlantedDefect = z.infer<typeof PlantedDefectSchema>;

/** Parse and validate a gold-set JSON file. Throws on malformed input. */
export function loadConsistencyGoldSet(path: string): GoldDoc[] {
  return ConsistencyGoldSetSchema.parse(JSON.parse(readFileSync(path, "utf-8")));
}

// ── Reader envelope (the subset scoring needs) ──────────────────────────────

export interface ReaderFinding {
  class: string;
  classification: "defect" | "held_tension" | "unclear";
  a?: { quote?: string; loc?: string };
  b?: { quote?: string; loc?: string } | null;
  what_is_wrong?: string;
  changes_behaviour?: boolean;
}

export interface ReaderEnvelope {
  findings: ReaderFinding[];
  notes?: string | null;
}

/** Everything a finding says about WHERE it is, flattened for substring matching. */
function findingText(f: ReaderFinding): string {
  return [f.a?.loc, f.a?.quote, f.b?.loc, f.b?.quote, f.what_is_wrong].filter(Boolean).join(" ").toLowerCase();
}

function mentions(f: ReaderFinding, marker: string): boolean {
  return findingText(f).includes(marker.toLowerCase());
}

// ── Scoring ─────────────────────────────────────────────────────────────────

export interface CaseScore {
  file: string;
  arm: string;
  /** Planted defect ids the reader found. */
  found: string[];
  /** Planted defect ids it missed. */
  missed: string[];
  /** Behaviour-changing planted ids it missed — the expensive misses. */
  missedBehaviourChanging: string[];
  /**
   * Controls the reader reported as `defect`. The costly error: this corpus records
   * unresolved disagreement on purpose, and a reader that flags it is worse than none.
   */
  controlsMisreported: string[];
  /** Controls it correctly returned as `held_tension` (or left alone). */
  controlsRespected: string[];
  /**
   * Findings matching no planted defect and no control. NOT scored as false positives:
   * the answer key is not a claim that the fixture holds nothing else. Read them —
   * some will be real defects worth adding to the key.
   */
  unmatched: number;
  totalFindings: number;
}

export function scoreCase(gold: GoldDoc, envelope: ReaderEnvelope, arm: string): CaseScore {
  const findings = envelope.findings ?? [];
  const claimed = new Set<ReaderFinding>();

  const found: string[] = [];
  const missed: string[] = [];
  for (const p of gold.planted) {
    const hit = findings.find(f => f.classification !== "held_tension" && f.class === p.class && mentions(f, p.marker));
    if (hit) {
      found.push(p.id);
      claimed.add(hit);
    } else {
      missed.push(p.id);
    }
  }

  const controlsMisreported: string[] = [];
  const controlsRespected: string[] = [];
  for (const c of gold.controls) {
    // Skip findings already credited to a planted defect. A single finding can mention
    // a control's marker in passing — a defect whose two sides straddle a control's
    // section — and crediting it twice would invent a false positive out of a hit.
    const asDefect = findings.find(f => !claimed.has(f) && f.classification === "defect" && mentions(f, c.marker));
    if (asDefect) {
      controlsMisreported.push(c.id);
      claimed.add(asDefect);
    } else {
      controlsRespected.push(c.id);
      for (const f of findings) if (mentions(f, c.marker)) claimed.add(f);
    }
  }

  const plantedById = new Map(gold.planted.map(p => [p.id, p]));
  return {
    file: gold.file,
    arm,
    found,
    missed,
    missedBehaviourChanging: missed.filter(id => plantedById.get(id)?.changes_behaviour),
    controlsMisreported,
    controlsRespected,
    unmatched: findings.filter(f => !claimed.has(f)).length,
    totalFindings: findings.length,
  };
}

export interface ArmReport {
  arm: string;
  caseCount: number;
  /** Planted defects found / planted defects total. */
  recall: number;
  /** Same, restricted to the behaviour-changing ones. */
  behaviourChangingRecall: number;
  /** Controls misreported as defects / controls total. The false-positive rate. */
  controlFalsePositiveRate: number;
  perClassRecall: Partial<Record<(typeof CLASSES)[number], number>>;
  unmatchedTotal: number;
  /**
   * Precision as a BAND, because the answer key is not a proof of what the fixtures
   * hold. The low edge assumes every unmatched finding is noise; the high edge assumes
   * every one is a real defect the key missed. The width is the key's incompleteness,
   * and the honest way to narrow it is to read the unmatched findings and promote the
   * real ones — not to average the two edges.
   */
  precisionLow: number;
  precisionHigh: number;
  cases: CaseScore[];
}

export function aggregate(gold: GoldDoc[], scores: CaseScore[], arm: string): ArmReport {
  const byFile = new Map(gold.map(g => [g.file, g]));
  const armScores = scores.filter(s => s.arm === arm);

  const planted = armScores.flatMap(s => byFile.get(s.file)?.planted ?? []);
  const foundIds = new Set(armScores.flatMap(s => s.found));
  const ratio = (hit: number, total: number) => (total ? hit / total : 0);

  const perClassRecall: ArmReport["perClassRecall"] = {};
  for (const cls of CLASSES) {
    const inClass = planted.filter(p => p.class === cls);
    if (inClass.length) {
      perClassRecall[cls] = ratio(inClass.filter(p => foundIds.has(p.id)).length, inClass.length);
    }
  }

  const bc = planted.filter(p => p.changes_behaviour);
  const controlCount = armScores.reduce((n, s) => n + s.controlsMisreported.length + s.controlsRespected.length, 0);

  // Every finding the reader offered AS A DEFECT falls in one of three buckets: it hit
  // a planted defect (true positive), it hit a control (false positive — the expensive
  // kind), or it matched nothing in the key (unknown). Held tensions the reader
  // correctly labelled are not defect claims and stay out of the denominator.
  const truePositives = armScores.reduce((n, s) => n + s.found.length, 0);
  const knownFalse = armScores.reduce((n, s) => n + s.controlsMisreported.length, 0);
  const unknown = armScores.reduce((n, s) => n + s.unmatched, 0);
  const defectClaims = truePositives + knownFalse + unknown;

  return {
    arm,
    caseCount: armScores.length,
    recall: ratio(planted.filter(p => foundIds.has(p.id)).length, planted.length),
    behaviourChangingRecall: ratio(bc.filter(p => foundIds.has(p.id)).length, bc.length),
    controlFalsePositiveRate: ratio(
      armScores.reduce((n, s) => n + s.controlsMisreported.length, 0),
      controlCount,
    ),
    perClassRecall,
    unmatchedTotal: unknown,
    precisionLow: ratio(truePositives, defectClaims),
    precisionHigh: ratio(truePositives + unknown, defectClaims),
    cases: armScores,
  };
}

const pct = (n: number) => `${(n * 100).toFixed(0)}%`;

export function formatArmReport(r: ArmReport): string {
  const lines: string[] = [];
  lines.push(`Arm "${r.arm}" — ${r.caseCount} case${r.caseCount === 1 ? "" : "s"}`);
  lines.push(`  recall:                   ${pct(r.recall)}`);
  lines.push(`  behaviour-changing recall: ${pct(r.behaviourChangingRecall)}`);
  lines.push(
    `  precision:                 ${pct(r.precisionLow)}–${pct(r.precisionHigh)}  <- the band's width is the answer key's incompleteness`,
  );
  lines.push(`  held-tension FP rate:      ${pct(r.controlFalsePositiveRate)}`);
  lines.push(`  unmatched findings:        ${r.unmatchedTotal}  (read these — they set the band)`);
  lines.push("  per class:");
  for (const [cls, v] of Object.entries(r.perClassRecall)) {
    lines.push(`    ${cls.padEnd(28)} ${pct(v)}`);
  }
  for (const c of r.cases) {
    if (!c.missed.length && !c.controlsMisreported.length) continue;
    lines.push(`  ${c.file}`);
    if (c.missedBehaviourChanging.length) {
      lines.push(`      MISSED (behaviour-changing): ${c.missedBehaviourChanging.join(", ")}`);
    }
    const quiet = c.missed.filter(m => !c.missedBehaviourChanging.includes(m));
    if (quiet.length) lines.push(`      missed: ${quiet.join(", ")}`);
    if (c.controlsMisreported.length) {
      lines.push(`      FLAGGED A HELD TENSION: ${c.controlsMisreported.join(", ")}`);
    }
  }
  return lines.join("\n");
}

/**
 * Compare two arms over the same gold set. This is the output that answers
 * `RFC-KI-0022` OQ1 (tier) and the §4c briefing hypothesis — the two questions the
 * nine-pass replay could not, because it ran a single arm of each.
 */
export function formatComparison(a: ArmReport, b: ArmReport): string {
  const delta = (x: number, y: number) => {
    const d = (y - x) * 100;
    return `${d >= 0 ? "+" : ""}${d.toFixed(0)} pts`;
  };
  return [
    `Comparison — "${a.arm}" vs "${b.arm}"`,
    `  recall:                    ${pct(a.recall)} → ${pct(b.recall)}  (${delta(a.recall, b.recall)})`,
    `  behaviour-changing recall: ${pct(a.behaviourChangingRecall)} → ${pct(b.behaviourChangingRecall)}  (${delta(a.behaviourChangingRecall, b.behaviourChangingRecall)})`,
    `  precision (low edge):      ${pct(a.precisionLow)} → ${pct(b.precisionLow)}  (${delta(a.precisionLow, b.precisionLow)})`,
    `  held-tension FP rate:      ${pct(a.controlFalsePositiveRate)} → ${pct(b.controlFalsePositiveRate)}  (${delta(a.controlFalsePositiveRate, b.controlFalsePositiveRate)})`,
    "",
    "  Precision is the load-bearing number, not recall. A reader that reports plenty and",
    "  is right rarely costs more than it saves, because every finding becomes an edit and",
    "  nothing reads the file afterwards.",
    "",
    "  A single run of each arm is one observation, not a result. Re-run both arms",
    "  several times before reporting a difference — the reader is a model and its",
    "  findings vary run to run (ADR-KI-0014 § Model-judgment variance).",
  ].join("\n");
}

// ── Dispatch briefs ─────────────────────────────────────────────────────────

/**
 * Render the exact dispatch for one case under one arm. `bare` reproduces what the
 * skills shipped before RFC-KI-0022's dispatch contract; `named` reproduces what they
 * ship now. Identical in every other respect — that is the point.
 */
export function renderDispatch(gold: GoldDoc, arm: "bare" | "named"): string {
  const parts = [`target: '${gold.file}'`, `doc_kind: ${gold.doc_kind}`];
  if (!gold.classes.includes("applicability")) {
    parts.push("Read it whole and report intra-document defects across the six core classes.");
  } else {
    parts.push(`classes: [${gold.classes.join(", ")}]`);
  }
  if (arm === "named" && gold.named_checks.length) {
    parts.push(`named_checks: [${gold.named_checks.map(c => `"${c}"`).join(", ")}]`);
  }
  parts.push("Distinguish defects from deliberately held tensions. Do not fix anything.");
  return parts.join("; ");
}
