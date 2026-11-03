import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import {
  loadConsistencyGoldSet,
  scoreCase,
  aggregate,
  renderDispatch,
  type GoldDoc,
  type ReaderEnvelope,
} from "../consistency-harness.js";

const gold: GoldDoc = {
  file: "fixtures/ADR-EVAL-0001.md",
  doc_kind: "source",
  classes: ["enumeration_integrity", "set_collision"],
  named_checks: ["§2 states a count — verify it"],
  planted: [
    {
      id: "count",
      class: "enumeration_integrity",
      marker: "four checks",
      changes_behaviour: false,
      also_mechanical: true,
    },
    {
      id: "sets",
      class: "set_collision",
      marker: "incident-review closure",
      changes_behaviour: true,
      also_mechanical: false,
    },
  ],
  controls: [{ id: "alts", marker: "pre-release checklist", why: "Alternatives Considered doing its job" }],
};

const finding = (over: Partial<ReaderEnvelope["findings"][number]> = {}) => ({
  class: "enumeration_integrity",
  classification: "defect" as const,
  a: { loc: "§2", quote: "four checks" },
  ...over,
});

describe("scoreCase", () => {
  it("credits a planted defect when class and marker both match", () => {
    const s = scoreCase(gold, { findings: [finding()] }, "named");
    expect(s.found).toEqual(["count"]);
    expect(s.missed).toEqual(["sets"]);
  });

  it("does not credit a marker match under the wrong class", () => {
    const s = scoreCase(gold, { findings: [finding({ class: "term_drift" })] }, "named");
    expect(s.found).toEqual([]);
    expect(s.unmatched).toBe(1);
  });

  it("separates behaviour-changing misses from quiet ones", () => {
    const s = scoreCase(gold, { findings: [finding()] }, "named");
    expect(s.missedBehaviourChanging).toEqual(["sets"]);
  });

  it("counts a control reported as a defect as a false positive", () => {
    const f = finding({ class: "set_collision", a: { loc: "§Alternatives", quote: "pre-release checklist" } });
    const s = scoreCase(gold, { findings: [f] }, "named");
    expect(s.controlsMisreported).toEqual(["alts"]);
    expect(s.controlsRespected).toEqual([]);
  });

  it("treats a control returned as held_tension as respected", () => {
    const f = finding({ classification: "held_tension", a: { loc: "§Alternatives", quote: "pre-release checklist" } });
    const s = scoreCase(gold, { findings: [f] }, "named");
    expect(s.controlsMisreported).toEqual([]);
    expect(s.controlsRespected).toEqual(["alts"]);
    expect(s.unmatched).toBe(0);
  });

  it("treats an untouched control as respected", () => {
    expect(scoreCase(gold, { findings: [] }, "named").controlsRespected).toEqual(["alts"]);
  });

  it("does not invent a false positive from a finding already credited to a defect", () => {
    // One finding whose two sides straddle the planted defect AND the control section.
    const f = finding({
      class: "set_collision",
      a: { loc: "§Rollout", quote: "incident-review closure" },
      b: { loc: "§Alternatives", quote: "pre-release checklist" },
    });
    const s = scoreCase(gold, { findings: [f] }, "named");
    expect(s.found).toEqual(["sets"]);
    expect(s.controlsMisreported).toEqual([]);
  });

  it("reports unmatched findings without scoring them as false positives", () => {
    const s = scoreCase(
      gold,
      { findings: [finding({ class: "orphaned_promise", a: { loc: "§9", quote: "elsewhere" } })] },
      "named",
    );
    expect(s.unmatched).toBe(1);
    expect(s.controlsMisreported).toEqual([]);
    expect(s.found).toEqual([]);
  });

  it("matches markers case-insensitively across every located field", () => {
    const f = finding({
      class: "set_collision",
      a: { loc: "§Rollout" },
      what_is_wrong: "adds INCIDENT-REVIEW CLOSURE",
    });
    expect(scoreCase(gold, { findings: [f] }, "named").found).toEqual(["sets"]);
  });
});

describe("aggregate", () => {
  it("computes recall, behaviour-changing recall, and the control FP rate", () => {
    const s = scoreCase(gold, { findings: [finding()] }, "named");
    const r = aggregate([gold], [s], "named");
    expect(r.recall).toBe(0.5);
    expect(r.behaviourChangingRecall).toBe(0);
    expect(r.controlFalsePositiveRate).toBe(0);
    expect(r.perClassRecall.enumeration_integrity).toBe(1);
    expect(r.perClassRecall.set_collision).toBe(0);
  });

  it("reports a perfect run as perfect", () => {
    const findings = [
      finding(),
      finding({ class: "set_collision", a: { loc: "§Rollout", quote: "incident-review closure" } }),
    ];
    const r = aggregate([gold], [scoreCase(gold, { findings }, "named")], "named");
    expect(r.recall).toBe(1);
    expect(r.behaviourChangingRecall).toBe(1);
  });

  it("ignores scores from another arm", () => {
    const s = scoreCase(gold, { findings: [finding()] }, "bare");
    expect(aggregate([gold], [s], "named").caseCount).toBe(0);
  });

  it("reports precision as a band whose width is the unmatched findings", () => {
    // One hit, one unmatched: precision is 1/2 if the unmatched is noise, 2/2 if real.
    const findings = [finding(), finding({ class: "orphaned_promise", a: { loc: "§9", quote: "elsewhere" } })];
    const r = aggregate([gold], [scoreCase(gold, { findings }, "named")], "named");
    expect(r.precisionLow).toBe(0.5);
    expect(r.precisionHigh).toBe(1);
  });

  it("collapses the band to a point when nothing is unmatched", () => {
    const r = aggregate([gold], [scoreCase(gold, { findings: [finding()] }, "named")], "named");
    expect(r.precisionLow).toBe(1);
    expect(r.precisionHigh).toBe(1);
  });

  it("counts a control reported as a defect against precision at both edges", () => {
    const f = finding({ class: "set_collision", a: { loc: "§Alternatives", quote: "pre-release checklist" } });
    const r = aggregate([gold], [scoreCase(gold, { findings: [finding(), f] }, "named")], "named");
    expect(r.precisionLow).toBe(0.5);
    expect(r.precisionHigh).toBe(0.5);
  });

  it("keeps correctly-labelled held tensions out of the precision denominator", () => {
    const held = finding({
      classification: "held_tension",
      a: { loc: "§Alternatives", quote: "pre-release checklist" },
    });
    const r = aggregate([gold], [scoreCase(gold, { findings: [finding(), held] }, "named")], "named");
    expect(r.precisionLow).toBe(1);
  });
});

describe("renderDispatch", () => {
  it("omits named_checks in the bare arm and includes them in the named arm", () => {
    expect(renderDispatch(gold, "bare")).not.toContain("named_checks");
    expect(renderDispatch(gold, "named")).toContain("§2 states a count");
  });

  it("keeps the two arms identical apart from the brief", () => {
    const strip = (s: string) =>
      s
        .split("; ")
        .filter(p => !p.startsWith("named_checks"))
        .join("; ");
    expect(strip(renderDispatch(gold, "named"))).toBe(strip(renderDispatch(gold, "bare")));
  });

  it("names the classes explicitly when applicability is requested", () => {
    const applicabilityCase: GoldDoc = { ...gold, classes: ["applicability"], named_checks: [] };
    expect(renderDispatch(applicabilityCase, "named")).toContain("classes: [applicability]");
  });
});

describe("the shipped gold set", () => {
  const set = loadConsistencyGoldSet(resolve(__dirname, "../consistency-gold-set.json"));

  it("parses and covers every class the reader implements", () => {
    const covered = new Set(set.flatMap(c => c.planted.map(p => p.class)));
    for (const cls of [
      "enumeration_integrity",
      "set_collision",
      "term_drift",
      "scope_overstatement",
      "orphaned_promise",
      "frontmatter_body_agreement",
      "applicability",
    ]) {
      expect(covered).toContain(cls);
    }
  });

  it("uses unique planted ids and control ids", () => {
    const ids = [...set.flatMap(c => c.planted.map(p => p.id)), ...set.flatMap(c => c.controls.map(c2 => c2.id))];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("holds defects the mechanical tier cannot reach", () => {
    const semantic = set.flatMap(c => c.planted).filter(p => !p.also_mechanical && p.changes_behaviour);
    expect(semantic.length).toBeGreaterThan(0);
  });

  it("requests applicability in its own case, never mixed with the core six", () => {
    for (const c of set.filter(c => c.classes.includes("applicability"))) {
      expect(c.classes).toEqual(["applicability"]);
    }
  });

  it("gives every case at least one named check to distinguish the arms", () => {
    for (const c of set) expect(c.named_checks.length).toBeGreaterThan(0);
  });
});
