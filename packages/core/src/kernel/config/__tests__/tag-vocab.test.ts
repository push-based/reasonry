import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { validateSourceFrontmatter } from "../../../features/validate/source-schema.js";

// Tags are validated against each initiative's OWN vocabulary (initiative.json),
// not a global enum. Two initiatives on one temp workspace, one engine over it.

const A = "vocab-fixture-alpha";
const B = "vocab-fixture-beta";
const A_TAGS = ["topic/performance", "topic/security", "kind/decision", "kind/process", "layer/service"];
const B_TAGS = ["topic/ownership", "kind/policy"]; // restricted subset — no tech-only facets

let ws: TempWorkspace;

beforeAll(() => {
  ws = new TempWorkspace();
  ws.addInitiative(A, { prefix: "ALPHA", tags: A_TAGS, recommends: ["summary"] });
  ws.addInitiative(B, { prefix: "BETA", tags: B_TAGS, recommends: ["summary"] });
});

afterAll(() => ws.cleanup());

function decision(initiative: string, tags: string[]) {
  return {
    doc_type: "decision",
    id: "DEC-XX-9999",
    title: "Test",
    status: "accepted",
    initiative,
    date: "2026-06-12",
    owners: ["x"],
    reviewers: ["y"],
    links: [],
    summary: "s",
    tags,
  };
}

const tagErrors = (initiative: string, tags: string[]) =>
  validateSourceFrontmatter(ws.engine, decision(initiative, tags), "test.md").errors.filter(e => /Invalid tag/.test(e));

describe("per-initiative tag vocabulary", () => {
  it("an initiative accepts every tag in its own vocabulary", () => {
    expect(tagErrors(A, A_TAGS)).toEqual([]);
  });

  it("an initiative rejects a tag outside its vocabulary", () => {
    expect(tagErrors(A, ["topic/bogus"]).length).toBe(1);
  });

  it("a restricted initiative accepts its subset", () => {
    expect(tagErrors(B, B_TAGS)).toEqual([]);
  });

  it("a restricted initiative rejects a tag only in another vocabulary", () => {
    expect(tagErrors(B, ["layer/service"]).length).toBe(1);
  });

  it("a restricted initiative rejects a bogus tag", () => {
    expect(tagErrors(B, ["not-a-real-tag"]).length).toBe(1);
  });

  it("leaves an initiative with no manifest unconstrained", () => {
    expect(tagErrors("no-such-initiative", ["anything", "goes"])).toEqual([]);
  });
});

describe("initiative manifests", () => {
  it("an initiative declares exactly the vocabulary in its manifest", () => {
    const tags = ws.engine.manifestConfig(A)?.tags ?? [];
    expect(tags).toContain("topic/performance");
    expect(tags).toContain("layer/service");
    expect(tags).not.toContain("topic/ownership"); // belongs to B only
  });

  it("a restricted initiative declares only its subset (no tech-only facets)", () => {
    const tags = ws.engine.manifestConfig(B)?.tags ?? [];
    expect(tags).toEqual(B_TAGS);
    expect(tags).toContain("topic/ownership");
    expect(tags).toContain("kind/policy");
    expect(tags).not.toContain("layer/service"); // belongs to A only
  });

  it("both fixture initiatives recommend a summary", () => {
    expect(ws.engine.manifestConfig(A)?.recommends ?? []).toContain("summary");
    expect(ws.engine.manifestConfig(B)?.recommends ?? []).toContain("summary");
  });
});
