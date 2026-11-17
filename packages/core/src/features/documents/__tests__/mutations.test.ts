import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scaffoldDocument } from "../scaffold.js";
import { transitionStatus, type TransitionResult } from "../transition.js";
import { reportIssue } from "../report.js";
import { checkTemplateConformance, extractH2 } from "../../conformance/template.js";
import { parseFrontmatter } from "../../../kernel/md/frontmatter.js";
import { TempWorkspace } from "@wikiphant/test-utils";
import { validateSourceCore } from "../../validate/source.js";
import { templateContracts } from "../../../kernel/config/types.js";

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
});

afterEach(() => {
  ws.cleanup();
});

function readFm(absPath: string) {
  return parseFrontmatter(readFileSync(absPath, "utf-8"));
}

// ── scaffoldDocument ─────────────────────────────────────────────────────────

describe("scaffoldDocument", () => {
  it("dry-run (execute omitted) returns planned id/fileName/content WITHOUT writing", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x", "kind/decision"] });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "My First Decision",
    });

    expect(res.executed).toBe(false);
    expect(res.id).toBe("DEC-PROJ-0001");
    expect(res.fileName).toBe("DEC-PROJ-0001-my-first-decision.md");
    // Default decision placement is the decisions/ root (no draft/ subdir exists yet).
    expect(res.filePath).toContain(join("decisions"));
    expect(res.filePath).not.toContain(join("decisions", "draft"));
    expect(res.content).toContain("doc_type: decision");
    expect(res.content).toContain("id: DEC-PROJ-0001");
    expect(res.content).toContain("status: draft");
    expect(res.content).toContain('initiative: "my-initiative"');
    // Nothing is written on disk in a dry run.
    expect(existsSync(res.filePath)).toBe(false);
  });

  it("caps a long title's slug at a word boundary so the filename fits in 255 bytes", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const title = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" "); // ~270 chars

    const res = await scaffoldDocument(ws.engine, {
      type: "evidence",
      initiative: "my-initiative",
      title,
      execute: true,
    });

    expect(existsSync(res.filePath)).toBe(true);
    expect(Buffer.byteLength(res.fileName)).toBeLessThanOrEqual(255);
    const slug = res.fileName.slice(`${res.id}-`.length, -".md".length);
    expect(`${title.replace(/ /g, "-")}-`.startsWith(`${slug}-`)).toBe(true);
    expect(readFm(res.filePath)!.title).toBe(title);
  });

  it("execute:true writes the file on disk with correct frontmatter", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Accepted Thing",
      execute: true,
    });

    expect(res.executed).toBe(true);
    expect(existsSync(res.filePath)).toBe(true);
    const fm = readFm(res.filePath);
    expect(fm).not.toBeNull();
    expect(fm!.doc_type).toBe("decision");
    expect(fm!.id).toBe("DEC-PROJ-0001");
    expect(fm!.status).toBe("draft");
    expect(fm!.initiative).toBe("my-initiative");
  });

  it("increments the next id when a doc already exists in the target tree", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0003-existing.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0003",
        title: "Existing",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# body",
    );

    const res = await scaffoldDocument(ws.engine, { type: "decision", initiative: "my-initiative", title: "Next One" });
    expect(res.id).toBe("DEC-PROJ-0004");
  });

  it("question scaffolds flat under questions/ with an open question id", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "question",
      initiative: "my-initiative",
      title: "A Proposal",
    });
    expect(res.id).toBe("Q-PROJ-0001");
    expect(res.filePath).toContain(join("questions"));
    expect(res.filePath).not.toContain(join("questions", "draft"));
    expect(res.content).toContain("doc_type: question");
  });

  it("evidence scaffolds flat under evidence/ with doc_type evidence", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "evidence",
      initiative: "my-initiative",
      title: "Some Evidence",
    });
    expect(res.id).toBe("EVID-PROJ-0001");
    expect(res.filePath).toContain(join("evidence"));
    expect(res.content).toContain("doc_type: evidence");
  });

  it("places a decision directly in decisions/, even when a draft/ subfolder exists", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    mkdirSync(join(ws.sourceRoot, "my-initiative", "decisions", "draft"), { recursive: true });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Draft Decision",
      execute: true,
    });
    expect(res.filePath).toContain(join("decisions", "DEC-PROJ-0001-draft-decision.md"));
    expect(res.filePath).not.toContain(join("decisions", "draft"));
    expect(existsSync(res.filePath)).toBe(true);
  });

  it("accepts a tag that is in the initiative vocabulary and emits it in the content", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x", "kind/decision"] });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Tagged",
      tags: ["topic/x"],
    });
    expect(res.content).toContain('tags: ["topic/x"]');
  });

  it("rejects a tag that is not in the initiative vocabulary", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x", "kind/decision"] });

    await expect(
      scaffoldDocument(ws.engine, { type: "decision", initiative: "my-initiative", title: "Bad Tag", tags: ["bogus"] }),
    ).rejects.toThrow(/Invalid tag=bogus/);
  });

  it("leaves tags unconstrained for an initiative with an empty vocabulary", async () => {
    ws.addInitiative("free-initiative", { prefix: "PROJ", tags: [] });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "free-initiative",
      title: "Anything Goes",
      tags: ["whatever"],
    });
    expect(res.content).toContain('tags: ["whatever"]');
  });

  // The `## Links` half of this test used to ban the section from all three types,
  // written the day BEFORE `templates` landed in config.schema.ts. The contract that
  // arrived next declares `## Links` required for evidence and optional for decision/question, and
  // the body guides agree with it (decision-mode.md caps it at "bare list, annotate only where
  // the relation is not obvious" — an annotation frontmatter cannot hold). The two
  // declarations then disagreed unnoticed for a year of commits, because the scaffold
  // literal happened to satisfy the test while violating the contract: 22 of 43 evidence documents in
  // the corpus warn "missing required ## Links" today. The contract wins — it is later,
  // it is what `validate` enforces, and the guides are written to it.
  //
  // What this test was actually protecting survives intact: links live in a flat
  // frontmatter array, never the old nested `related:` map.
  it("scaffolds the flat links: [] frontmatter shape, never the old nested related: map", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const decision = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Flat Links Decision",
    });
    const question = await scaffoldDocument(ws.engine, {
      type: "question",
      initiative: "my-initiative",
      title: "Flat Links Question",
    });
    const evid = await scaffoldDocument(ws.engine, {
      type: "evidence",
      initiative: "my-initiative",
      title: "Flat Links Evidence",
    });

    for (const res of [decision, question, evid]) {
      expect(res.content).toContain("links: []");
      expect(res.content).not.toContain("related:");
    }

    // Body `## Links` follows the contract, not a blanket ban: required for evidence,
    // optional (so unscaffolded) for decision/question.
    expect(evid.content).toContain("## Links");
    expect(decision.content).not.toContain("## Links");
    expect(question.content).not.toContain("## Links");
  });

  // Regression: the highest-existing-ID scan used to be rooted at targetDir, so aiming
  // the scaffold at any subtree that did not itself hold the highest-numbered doc
  // restarted the sequence at 0001 and minted an ID colliding with an existing document.
  // targetDir is placement only — the scan is always initiative-scoped.
  describe("ID minting is initiative-scoped, not targetDir-scoped", () => {
    it("continues the sequence when scaffolding into an empty sibling subdirectory", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });
      ws.writeSource(
        "my-initiative/decisions/DEC-PROJ-0001-existing.md",
        {
          doc_type: "decision",
          id: "DEC-PROJ-0001",
          title: "Existing",
          status: "accepted",
          initiative: "my-initiative",
          date: "2026-01-01",
        },
        "# body",
      );
      // The empty directory the caller points at — the collision trigger.
      const pending = join(ws.sourceRoot, "my-initiative", "decisions", "pending");
      mkdirSync(pending, { recursive: true });

      const res = await scaffoldDocument(ws.engine, {
        type: "decision",
        initiative: "my-initiative",
        title: "Next One",
        targetDir: pending,
        execute: true,
      });

      expect(res.id).toBe("DEC-PROJ-0002"); // NOT DEC-PROJ-0001
      expect(res.filePath).toContain(join("decisions", "pending"));
      expect(readFm(res.filePath)!.id).toBe("DEC-PROJ-0002");
    });

    it("sees the highest ID wherever it sits in the initiative, across status folders", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });
      for (const [n, folder] of [
        ["0002", "draft"],
        ["0007", "accepted"],
        ["0004", "archived"],
      ] as const) {
        ws.writeSource(
          `my-initiative/decisions/${folder}/DEC-PROJ-${n}-doc.md`,
          {
            doc_type: "decision",
            id: `DEC-PROJ-${n}`,
            title: `Doc ${n}`,
            status: "draft",
            initiative: "my-initiative",
            date: "2026-01-01",
          },
          "# body",
        );
      }
      const pending = join(ws.sourceRoot, "my-initiative", "decisions", "pending");
      mkdirSync(pending, { recursive: true });

      const res = await scaffoldDocument(ws.engine, {
        type: "decision",
        initiative: "my-initiative",
        title: "After The Max",
        targetDir: pending,
      });

      expect(res.id).toBe("DEC-PROJ-0008");
    });

    it.each([
      ["question", "questions", "Q-PROJ-0003", "Q-PROJ-0004"],
      ["evidence", "evidence", "EVID-PROJ-0003", "EVID-PROJ-0004"],
    ] as const)("%s minting ignores an empty targetDir the same way", async (type, subdir, existingId, expectedId) => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });
      ws.writeSource(
        `my-initiative/${subdir}/${existingId}-existing.md`,
        {
          doc_type: type === "question" ? "question" : "evidence",
          id: existingId,
          title: "Existing",
          status: "accepted",
          initiative: "my-initiative",
          date: "2026-01-01",
        },
        "# body",
      );
      const nested = join(ws.sourceRoot, "my-initiative", subdir, "inbox");
      mkdirSync(nested, { recursive: true });

      const res = await scaffoldDocument(ws.engine, {
        type,
        initiative: "my-initiative",
        title: "Newcomer",
        targetDir: nested,
      });

      expect(res.id).toBe(expectedId);
    });

    it("does not let another initiative's numbering leak in", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });
      ws.addInitiative("other-initiative", { prefix: "PROJ" });
      ws.writeSource(
        "other-initiative/decisions/DEC-PROJ-0042-elsewhere.md",
        {
          doc_type: "decision",
          id: "DEC-PROJ-0042",
          title: "Elsewhere",
          status: "accepted",
          initiative: "other-initiative",
          date: "2026-01-01",
        },
        "# body",
      );

      const res = await scaffoldDocument(ws.engine, {
        type: "decision",
        initiative: "my-initiative",
        title: "Fresh Start",
      });

      expect(res.id).toBe("DEC-PROJ-0001");
    });
  });

  // Regression: IDs are derived from a filesystem scan, so scan→write was a race.
  // Two scaffolds issued together both saw highest=N and both minted N+1: with the
  // same title that silently OVERWROTE the first file, with different titles it left
  // two documents declaring one id — caught only later, by validate(ws.engine). Executes are
  // now serialized in-process and written exclusively (`wx`) with a bounded retry.
  describe("concurrent execution mints distinct IDs", () => {
    it("gives every concurrent scaffold its own id and its own file", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });

      const results = await Promise.all(
        ["First Thing", "Second Thing", "Third Thing"].map(title =>
          scaffoldDocument(ws.engine, { type: "decision", initiative: "my-initiative", title, execute: true }),
        ),
      );

      const ids = results.map(r => r.id).sort();
      expect(ids).toEqual(["DEC-PROJ-0001", "DEC-PROJ-0002", "DEC-PROJ-0003"]);
      // Every file must exist AND its frontmatter id must match the id handed back —
      // an overwrite shows up here as a missing file or a mismatched id.
      for (const res of results) {
        expect(existsSync(res.filePath)).toBe(true);
        expect(readFm(res.filePath)!.id).toBe(res.id);
      }
    });

    it("does not clobber when concurrent scaffolds share a title (identical file name)", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });

      const results = await Promise.all([
        scaffoldDocument(ws.engine, {
          type: "decision",
          initiative: "my-initiative",
          title: "Same Title",
          execute: true,
        }),
        scaffoldDocument(ws.engine, {
          type: "decision",
          initiative: "my-initiative",
          title: "Same Title",
          execute: true,
        }),
      ]);

      expect(new Set(results.map(r => r.id)).size).toBe(2);
      expect(new Set(results.map(r => r.filePath)).size).toBe(2);
      for (const res of results) {
        expect(existsSync(res.filePath)).toBe(true);
        expect(readFm(res.filePath)!.id).toBe(res.id);
      }
    });

    it("serializes concurrent open question scaffolds too", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });

      const results = await Promise.all([
        scaffoldDocument(ws.engine, {
          type: "question",
          initiative: "my-initiative",
          title: "Proposal A",
          execute: true,
        }),
        scaffoldDocument(ws.engine, {
          type: "question",
          initiative: "my-initiative",
          title: "Proposal B",
          execute: true,
        }),
      ]);

      expect(results.map(r => r.id).sort()).toEqual(["Q-PROJ-0001", "Q-PROJ-0002"]);
    });
  });

  // A dry run reserves nothing — it predicts. Callers that preview several documents
  // and read the repeated id as a reservation write them on top of each other.
  describe("idProvisional marks an unreserved id", () => {
    it("is true for a dry run and false once written", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });

      const preview = await scaffoldDocument(ws.engine, {
        type: "decision",
        initiative: "my-initiative",
        title: "Preview Me",
      });
      expect(preview.idProvisional).toBe(true);

      const written = await scaffoldDocument(ws.engine, {
        type: "decision",
        initiative: "my-initiative",
        title: "Write Me",
        execute: true,
      });
      expect(written.idProvisional).toBe(false);
    });

    it("returns the SAME id for back-to-back dry runs, and advances only on execute", async () => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });

      const a = await scaffoldDocument(ws.engine, { type: "question", initiative: "my-initiative", title: "One" });
      const b = await scaffoldDocument(ws.engine, { type: "question", initiative: "my-initiative", title: "Two" });
      expect(a.id).toBe("Q-PROJ-0001");
      expect(b.id).toBe("Q-PROJ-0001"); // by design — nothing was reserved

      await scaffoldDocument(ws.engine, { type: "question", initiative: "my-initiative", title: "One", execute: true });
      const c = await scaffoldDocument(ws.engine, { type: "question", initiative: "my-initiative", title: "Two" });
      expect(c.id).toBe("Q-PROJ-0002");
    });
  });

  it("rejects an unknown initiative", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    await expect(
      scaffoldDocument(ws.engine, { type: "decision", initiative: "does-not-exist", title: "T" }),
    ).rejects.toThrow(/initiative must be one of/);
  });

  it("rejects an empty title", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    await expect(
      scaffoldDocument(ws.engine, { type: "decision", initiative: "my-initiative", title: "" }),
    ).rejects.toThrow(/title is required/);
  });

  // Regression: title/summary used to be hand-wrapped in quotes (`title: "${title}"`), so a
  // `"` or `\` in the value terminated the scalar and corrupted the *whole* frontmatter block.
  // parseFrontmatter() swallows that parse error and returns null, so the file was written
  // successfully but read back as having NO frontmatter — invisible to the graph/index rather
  // than loudly broken. These assert the round-trip, not merely that a write happened.
  it.each(["decision", "question", "evidence"] as const)(
    "emits parseable frontmatter for a double-quoted title in a %s",
    async type => {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });
      const title = 'Introduction to "Deep Learning"';

      const res = await scaffoldDocument(ws.engine, { type, initiative: "my-initiative", title, execute: true });

      const fm = readFm(res.filePath);
      expect(fm).not.toBeNull(); // null here means "parsed as no frontmatter at all"
      expect(fm!.id).toBe(res.id);
      expect(fm!.title).toBe(title); // exact round-trip, not just parseable
      expect(fm!.initiative).toBe("my-initiative");
    },
  );

  it.each([
    ["a backslash", "Windows path C:\\Users\\x"],
    ["both a quote and a backslash", 'Both "quoted" and \\ slashed'],
  ])("emits parseable frontmatter for a title containing %s", async (_label, title) => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title,
      execute: true,
    });

    const fm = readFm(res.filePath);
    expect(fm).not.toBeNull();
    expect(fm!.id).toBe("DEC-PROJ-0001");
    expect(fm!.title).toBe(title);
  });

  it("emits parseable frontmatter for a double-quoted summary", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const summary = 'Covers the "attention" mechanism.';

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Clean Title",
      summary,
      execute: true,
    });

    const fm = readFm(res.filePath);
    expect(fm).not.toBeNull();
    expect(fm!.id).toBe("DEC-PROJ-0001");
    expect(fm!.summary).toBe(summary);
  });

  // ── Body conforms to the template contract ────────────────────────────────
  //
  // The scaffold used to hold its own copy of each body skeleton, and the copies had
  // drifted from the contract that `validate --target source` enforces: the decision
  // skeleton emitted a `## Status` section no contract admits and phrased its Decision
  // prompts as questions (`templates.decision.noQuestionsIn`), and the evidence document skeleton omitted
  // the required `## Links`. Every scaffolded document opened with warnings against it.
  // These tests pin the fix — the body is projected from the contract, so the tool
  // cannot emit a document that fails the checker.

  it.each([
    ["decision", "decision"],
    ["question", "question"],
    ["evidence", "evidence"],
  ] as const)("scaffolds a %s whose body passes checkTemplateConformance", async (type, docTypeValue) => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type,
      initiative: "my-initiative",
      title: "Conformance Check",
      summary: "One short sentence.",
      execute: true,
    });

    const raw = readFileSync(res.filePath, "utf-8");
    const fm = parseFrontmatter(raw);
    expect(fm).not.toBeNull();
    expect(fm!.doc_type).toBe(docTypeValue);

    const body = raw.replace(/^---\n[\s\S]*?\n---\n/, "");
    expect(checkTemplateConformance(fm!, body, raw.split("\n").length, templateContracts(ws.engine.config))).toEqual(
      [],
    );
  });

  it.each([
    ["decision", ["Context", "Decision", "Consequences", "Alternatives Considered"]],
    [
      "question",
      [
        "Summary",
        "Problem Statement",
        "Goals",
        "Non-Goals",
        "Proposal",
        "Tradeoffs",
        "Rollout Plan",
        "Risks",
        "Open Questions",
      ],
    ],
    // Evidence carries exactly its two universal sections. The measurement and
    // craft-reference shapes are both `optional`, and they are mutually exclusive —
    // emitting the union would hand every evidence document three headings to delete.
    ["evidence", ["What This Evidence Is", "Links"]],
  ] as const)("emits exactly the required sections for a %s, in contract order", async (type, expected) => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, { type, initiative: "my-initiative", title: "Sections" });

    expect(extractH2(res.content).map(h => h.text)).toEqual(expected);
  });
});

// ── transitionStatus ───────────────────────────────────────────────────────────

describe("transitionStatus", () => {
  it("execute:true changes the status and leaves the decision where it is", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const oldPath = ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-thing.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Thing",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "accepted",
      execute: true,
    });

    expect(res.executed).toBe(true);
    expect(res.fromStatus).toBe("draft");
    expect(res.toStatus).toBe("accepted");
    expect(res.newFilePath).toBe(res.filePath);
    expect(readFileSync(oldPath, "utf-8")).toContain("status: accepted");
  });

  it("dry-run does NOT rewrite the file", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const oldPath = ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-thing.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Thing",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "accepted" });

    expect(res.executed).toBe(false);
    expect(res.newFilePath).toBe(res.filePath);
    expect(readFileSync(oldPath, "utf-8")).toContain('status: "draft"');
  });

  it("leaves non-decision doc types in place (no folder move)", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const questionPath = ws.writeSource(
      "my-initiative/questions/Q-PROJ-0001-idea.md",
      {
        doc_type: "question",
        id: "Q-PROJ-0001",
        title: "Idea",
        status: "open",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, {
      id: "Q-PROJ-0001",
      toStatus: "resolved",
      execute: true,
    });

    expect(res.filePath).toBe(res.newFilePath);
    expect(existsSync(questionPath)).toBe(true);
    expect(readFileSync(questionPath, "utf-8")).toContain("status: resolved");
  });

  it("requires succeededBy when transitioning to superseded", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-old.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Old",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );

    await expect(
      transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "superseded", execute: true }),
    ).rejects.toThrow(/Superseding needs succeeded_by/);
    // An empty list names no successor and must be rejected the same way.
    await expect(
      transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "superseded", succeededBy: [], execute: true }),
    ).rejects.toThrow(/Superseding needs succeeded_by/);
  });

  it("superseded transition adds succeeded_by + deprecation notice, and moves the file", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-old.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Old",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-new.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "New",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-02",
        links: [],
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "superseded",
      succeededBy: ["DEC-PROJ-0002"],
      execute: true,
    });

    const descs = res.actions.map(a => a.description).join("\n");
    expect(descs).toContain('Add succeeded_by: "DEC-PROJ-0002"');
    expect(descs).toContain("deprecation notice");
    // The retired scalar must not appear in the action list an agent reads.
    expect(descs).not.toContain("superseded_by");

    const movedPath = join(ws.sourceRoot, "my-initiative", "decisions", "DEC-PROJ-0001-old.md");
    expect(existsSync(movedPath)).toBe(true);
    const moved = readFileSync(movedPath, "utf-8");
    expect(moved).toContain("status: superseded");
    expect(moved).toContain('succeeded_by: ["DEC-PROJ-0002"]');
    expect(moved).not.toContain("superseded_by:");
    expect(moved).toContain("Superseded by DEC-PROJ-0002");
  });

  // `succeeded_by` is append-tolerant: a document can gain a second successor in a
  // later transition, and partial supersession lets a live document already carry one.
  // The scalar it replaced could only ever hold a single ID, so each of these shapes
  // is behaviour the old write path could not express.
  describe("succeeded_by is append-tolerant", () => {
    function seedPair(ws: TempWorkspace, fmExtra: string): string {
      ws.addInitiative("my-initiative", { prefix: "PROJ" });
      const dir = join(ws.sourceRoot, "my-initiative", "decisions");
      mkdirSync(dir, { recursive: true });
      const target = join(dir, "DEC-PROJ-0001-old.md");
      writeFileSync(
        target,
        `---\ndoc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n${fmExtra}---\n\n# body\n`,
        "utf-8",
      );
      return join(ws.sourceRoot, "my-initiative", "decisions", "DEC-PROJ-0001-old.md");
    }

    async function supersede(succeededBy: string[]): Promise<TransitionResult> {
      return transitionStatus(ws.engine, {
        id: "DEC-PROJ-0001",
        toStatus: "superseded",
        succeededBy,
        execute: true,
      });
    }

    it("appends to an existing single-line flow array instead of overwriting it", async () => {
      const movedPath = seedPair(ws, 'succeeded_by: ["DEC-PROJ-0009"]\n');
      await supersede(["DEC-PROJ-0002"]);

      const moved = readFileSync(movedPath, "utf-8");
      // The pre-existing successor survives — the scalar's replace-in-place lost it.
      expect(moved).toContain('succeeded_by: ["DEC-PROJ-0009", "DEC-PROJ-0002"]');
    });

    it("appends an item to an existing block list, preserving its indentation", async () => {
      const movedPath = seedPair(ws, 'succeeded_by:\n  - "DEC-PROJ-0009"\n');
      await supersede(["DEC-PROJ-0002"]);

      const moved = readFileSync(movedPath, "utf-8");
      expect(moved).toContain('  - "DEC-PROJ-0009"\n  - "DEC-PROJ-0002"');
      // Block shape is preserved, not reserialized into a flow array (DEC-KI-0006).
      expect(moved).toContain("succeeded_by:\n");
      expect(moved).not.toContain("succeeded_by: [");
    });

    it("does not duplicate an ID that is already recorded", async () => {
      const movedPath = seedPair(ws, 'succeeded_by: ["DEC-PROJ-0002"]\n');
      const res = await supersede(["DEC-PROJ-0002"]);

      const moved = readFileSync(movedPath, "utf-8");
      expect(moved).toContain('succeeded_by: ["DEC-PROJ-0002"]');
      expect(moved.match(/DEC-PROJ-0002/g)?.filter(Boolean).length).toBeGreaterThan(0);
      // Exactly one occurrence inside the frontmatter array.
      const fm = moved.slice(0, moved.indexOf("\n---\n", 3));
      expect(fm.match(/DEC-PROJ-0002/g)).toHaveLength(1);
      expect(res.actions.map(a => a.description).join("\n")).toContain(
        'succeeded_by already lists "DEC-PROJ-0002" — no change',
      );
    });

    // Append-tolerance makes re-transitioning a supported operation, which is exactly
    // what makes an unconditional banner a duplicate-stacking bug: the array reports
    // "no change" while the body grows another notice on every run.
    it("adds no deprecation banner when nothing new was recorded", async () => {
      const movedPath = seedPair(ws, 'succeeded_by: ["DEC-PROJ-0002"]\n');
      const res = await supersede(["DEC-PROJ-0002"]);

      const moved = readFileSync(movedPath, "utf-8");
      expect(moved.match(/⚠️ \*\*Superseded by/g) ?? []).toHaveLength(0);
      expect(res.actions.map(a => a.description).join("\n")).not.toContain("Add deprecation notice");
    });

    it("banners only the successors this transition actually recorded", async () => {
      const movedPath = seedPair(ws, 'succeeded_by: ["DEC-PROJ-0002"]\n');
      const res = await supersede(["DEC-PROJ-0002", "DEC-PROJ-0003"]);

      const moved = readFileSync(movedPath, "utf-8");
      const banners = moved.match(/⚠️ \*\*Superseded by [^*]+\*\*/g) ?? [];
      expect(banners).toHaveLength(1);
      expect(banners[0]).toContain("DEC-PROJ-0003");
      expect(banners[0]).not.toContain("DEC-PROJ-0002");
      expect(res.actions.map(a => a.description).join("\n")).toContain("Add deprecation notice");
    });

    it("records several successors from one transition", async () => {
      const movedPath = seedPair(ws, "");
      const res = await supersede(["DEC-PROJ-0002", "DEC-PROJ-0003"]);

      const moved = readFileSync(movedPath, "utf-8");
      expect(moved).toContain('succeeded_by: ["DEC-PROJ-0002", "DEC-PROJ-0003"]');
      const descs = res.actions.map(a => a.description).join("\n");
      expect(descs).toContain('Add succeeded_by: "DEC-PROJ-0002"');
      expect(descs).toContain('Add succeeded_by: "DEC-PROJ-0003"');
      // Both successors are named in the deprecation notice.
      expect(moved).toContain("Superseded by DEC-PROJ-0002, DEC-PROJ-0003");
    });

    it("turns an empty array into a one-element one", async () => {
      const movedPath = seedPair(ws, "succeeded_by: []\n");
      await supersede(["DEC-PROJ-0002"]);

      expect(readFileSync(movedPath, "utf-8")).toContain('succeeded_by: ["DEC-PROJ-0002"]');
    });
  });

  it("rejects an invalid target status", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    await expect(transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "totally-bogus" })).rejects.toThrow(
      /Invalid to_status/,
    );
  });

  it("rejects when the document cannot be found", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    await expect(transitionStatus(ws.engine, { id: "DEC-PROJ-9999", toStatus: "accepted" })).rejects.toThrow(
      /Document not found/,
    );
  });

  // ── Status → folder ───────────────────────────────────────────────────────
  //
  // STATUS_FOLDERS had no test. The transition path reads it to decide where a decision
  // lands, so a typo or a stale entry silently misfiles every document of that status,
  // and the only symptom is a directory nobody expected. These pin the mapping against
  // the behaviour rather than against the table.
  //
  // The `pending` entry is what motivated them: it was a second spelling of `proposed`,
  // and BOTH mapped to a folder named `pending/` — a directory whose name matched
  // neither the status a reader would write nor the one the tool preferred.

  it.each([
    ["draft", "draft"],
    ["accepted", "accepted"],
    ["rejected", "rejected"],
    ["superseded", "superseded"],
  ])("keeps a decision transitioned to %s in decisions/ (not decisions/%s/)", async (toStatus, folder) => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-mover.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Mover",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus,
      ...(toStatus === "superseded" ? { succeededBy: ["DEC-PROJ-0002"] } : {}),
      execute: true,
    });

    expect(res.newFilePath).toBe(res.filePath);
    expect(res.newFilePath).not.toContain(join("decisions", folder));
    expect(existsSync(join(ws.root, res.newFilePath))).toBe(true);
  });

  it("rejects `pending`, which is no longer a status", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    await expect(transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "pending" })).rejects.toThrow(
      /Invalid to_status/,
    );
  });
});

// ── reportIssue ────────────────────────────────────────────────────────────────

describe("reportIssue", () => {
  function seedSource() {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-x.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "X",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );
  }

  it("dry-run returns the planned report id/content WITHOUT writing a file", async () => {
    seedSource();

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "Docs drifted.",
    });

    expect(res.executed).toBe(false);
    expect(res.report_id).toBe("RPT-0001");
    expect(res.path).toContain(join("reports", "RPT-0001-dec-proj-0001-drift.md"));
    expect(res.content).toContain("report_type: drift");
    expect(res.content).toContain("status: open");
    expect(res.content).toContain('reporter: "unknown"');
    expect(res.content).toContain("Docs drifted.");
    expect(existsSync(join(ws.root, "source", "reports", "RPT-0001-dec-proj-0001-drift.md"))).toBe(false);
  });

  it("execute:true writes source/reports/RPT-NNNN-*.md with the resolved initiative", async () => {
    seedSource();

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "Docs drifted.",
      execute: true,
    });

    expect(res.executed).toBe(true);
    const abs = join(ws.root, "source", "reports", "RPT-0001-dec-proj-0001-drift.md");
    expect(existsSync(abs)).toBe(true);
    const written = readFileSync(abs, "utf-8");
    expect(written).toContain("doc_type: report");
    expect(written).toContain("id: RPT-0001");
    expect(written).toContain("report_type: drift");
    expect(written).toContain('initiative: "my-initiative"');
    expect(written).toContain("  - DEC-PROJ-0001");
  });

  it("increments the RPT id past an existing report", async () => {
    seedSource();
    ws.writeReport(
      "RPT-0001-existing.md",
      {
        doc_type: "report",
        id: "RPT-0001",
        title: "Existing",
        report_type: "drift",
        status: "open",
        date: "2026-01-01",
        reporter: "someone",
        initiative: "my-initiative",
      },
      "# body",
    );

    const res = await reportIssue(ws.engine, {
      type: "contradiction",
      related_sources: ["DEC-PROJ-0001"],
      description: "Conflict.",
    });
    expect(res.report_id).toBe("RPT-0002");
  });

  // Same derived-ID race as scaffoldDocument — RPT ids come from the same scan.
  it("gives every concurrent report its own id and its own file", async () => {
    seedSource();

    const results = await Promise.all(
      (["drift", "contradiction", "missing-evidence"] as const).map(type =>
        reportIssue(ws.engine, {
          type,
          related_sources: ["DEC-PROJ-0001"],
          description: `${type} found.`,
          execute: true,
        }),
      ),
    );

    expect(results.map(r => r.report_id).sort()).toEqual(["RPT-0001", "RPT-0002", "RPT-0003"]);
    for (const res of results) {
      expect(existsSync(join(ws.root, res.path))).toBe(true);
    }
  });

  it("does not clobber when concurrent reports share a type and source (identical file name)", async () => {
    seedSource();
    // Warm the source-lookup cache first. Cold, the first call's findFileById walk is
    // so much slower than the second's that the two accidentally serialize and never
    // race at all — the test then passes with or without the fix.
    await reportIssue(ws.engine, { type: "drift", related_sources: ["DEC-PROJ-0001"], description: "warm" });

    const results = await Promise.all([
      reportIssue(ws.engine, { type: "drift", related_sources: ["DEC-PROJ-0001"], description: "one", execute: true }),
      reportIssue(ws.engine, { type: "drift", related_sources: ["DEC-PROJ-0001"], description: "two", execute: true }),
    ]);

    expect(new Set(results.map(r => r.report_id)).size).toBe(2);
    expect(new Set(results.map(r => r.path)).size).toBe(2);
    for (const res of results) {
      expect(existsSync(join(ws.root, res.path))).toBe(true);
    }
  });

  it("honors a provided reporter", async () => {
    seedSource();

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "d",
      reporter: "agent",
    });
    expect(res.content).toContain('reporter: "agent"');
  });

  it("includes a Context section when context is provided", async () => {
    seedSource();

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "d",
      context: "extra background here",
    });
    expect(res.content).toContain("## Context");
    expect(res.content).toContain("extra background here");
  });

  it("labels the initiative cross-initiative when sources span initiatives", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.addInitiative("other-initiative", { prefix: "OPS" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-x.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "X",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );
    ws.writeSource(
      "other-initiative/decisions/DEC-OPS-0001-y.md",
      {
        doc_type: "decision",
        id: "DEC-OPS-0001",
        title: "Y",
        status: "accepted",
        initiative: "other-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001", "DEC-OPS-0001"],
      description: "d",
    });
    expect(res.content).toContain('initiative: "cross-initiative"');
  });

  it("rejects an invalid report type", async () => {
    seedSource();

    await expect(
      // deliberately bypass the union type to exercise the runtime guard
      reportIssue(ws.engine, { type: "not-a-type" as never, related_sources: ["DEC-PROJ-0001"], description: "d" }),
    ).rejects.toThrow(/INVALID_REPORT_TYPE/);
  });

  it("rejects an empty related_sources list", async () => {
    seedSource();

    await expect(reportIssue(ws.engine, { type: "drift", related_sources: [], description: "d" })).rejects.toThrow(
      /at least one source/,
    );
  });

  it("rejects a related_source that does not resolve to a document", async () => {
    seedSource();

    await expect(
      reportIssue(ws.engine, { type: "drift", related_sources: ["NOPE-0001"], description: "d" }),
    ).rejects.toThrow(/INVALID_SOURCE_ID/);
  });

  // Regression: `reporter` is caller-supplied free text and was hand-wrapped in quotes,
  // corrupting the report's frontmatter the same way a quoted scaffold title did.
  it("emits parseable frontmatter for a double-quoted reporter", async () => {
    seedSource();
    const reporter = 'agent "scribe"';

    await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "d",
      reporter,
      execute: true,
    });

    const abs = join(ws.root, "source", "reports", "RPT-0001-dec-proj-0001-drift.md");
    const fm = parseFrontmatter(readFileSync(abs, "utf-8"));
    expect(fm).not.toBeNull();
    expect(fm!.id).toBe("RPT-0001");
    expect(fm!.reporter).toBe(reporter);
  });
});

describe("transitionStatus — superseded with no successor", () => {
  it("writes the reason into a banner, and validate accepts the document", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x"] });
    const path = ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-gone.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Gone",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
      owners: ["team"],
      reviewers: ["rev"],
      links: [],
    });
    await expect(
      transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "superseded", execute: true }),
    ).rejects.toThrow(/or a reason/);

    await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "superseded",
      reason: "The service it governed was shut down.",
      execute: true,
    });
    expect(readFileSync(path, "utf-8")).toMatch(
      /^> ⚠️ \*\*Superseded\*\* on \d{4}-\d{2}-\d{2}: The service it governed was shut down\.$/m,
    );
    ws.reset();
    const result = await validateSourceCore(ws.engine);
    expect(result.issues.flatMap(i => i.errors)).toEqual([]);
  });
});

describe("transitionStatus — closing a report", () => {
  async function openReport(): Promise<string> {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-x.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "X",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# body",
    );
    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "Docs drifted.",
      execute: true,
    });
    ws.reset();
    return join(ws.root, res.path);
  }

  it("writes the resolution block and replaces the placeholder with the note, and the report validates", async () => {
    const path = await openReport();
    await transitionStatus(ws.engine, {
      id: "RPT-0001",
      toStatus: "resolved",
      resolution: {
        action: "source-updated",
        note: "DEC-PROJ-0001 now matches the code.",
        resultingDocs: ["DEC-PROJ-0001"],
      },
      execute: true,
    });
    const text = readFileSync(path, "utf-8");
    const fm = parseFrontmatter(text)!;
    expect(fm.status).toBe("resolved");
    expect(fm.resolution).toMatchObject({
      resolved_by: "maintainer",
      action: "source-updated",
      resulting_docs: ["DEC-PROJ-0001"],
      note: "DEC-PROJ-0001 now matches the code.",
    });
    expect(text).toContain("## Resolution\n\nDEC-PROJ-0001 now matches the code.\n");
    expect(text).not.toContain("<Pending");
    ws.reset();
    const result = await validateSourceCore(ws.engine);
    expect(result.issues.filter(i => i.file.includes("RPT-0001")).flatMap(i => i.errors)).toEqual([]);
  });

  it("refuses to resolve a report without a note, and a resolution on anything but a report", async () => {
    await openReport();
    await expect(transitionStatus(ws.engine, { id: "RPT-0001", toStatus: "resolved" })).rejects.toThrow(
      /needs resolution/,
    );
    await expect(
      transitionStatus(ws.engine, {
        id: "RPT-0001",
        toStatus: "resolved",
        resolution: { action: "made-up", note: "x" },
      }),
    ).rejects.toThrow(/Invalid resolution action/);
    await expect(
      transitionStatus(ws.engine, {
        id: "DEC-PROJ-0001",
        toStatus: "superseded",
        reason: "gone",
        resolution: { action: "source-updated", note: "x" },
      }),
    ).rejects.toThrow(/only when a report moves to resolved/);
  });
});

describe("scaffoldDocument — types beyond decision, open question, and evidence", () => {
  it("builds a named ID from the name, files it under the type's folder, and refuses a second one", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const r = await scaffoldDocument(ws.engine, {
      type: "plan",
      name: "Road map",
      initiative: "my-initiative",
      title: "Roadmap",
      execute: true,
    });
    expect(r.id).toBe("PLAN-ROAD-MAP");
    expect(r.filePath).toBe(join(ws.sourceRoot, "my-initiative", "plan", "road-map.md"));
    const fm = readFm(r.filePath)!;
    expect(fm).toMatchObject({ doc_type: "plan", id: "PLAN-ROAD-MAP", status: "active" });
    expect(readFileSync(r.filePath, "utf-8")).toContain("\n# Roadmap\n");
    await expect(
      scaffoldDocument(ws.engine, {
        type: "plan",
        name: "road map",
        initiative: "my-initiative",
        title: "Again",
        execute: true,
      }),
    ).rejects.toThrow(/already has PLAN-ROAD-MAP/);
  });

  it("builds a fixed ID, and needs a name only where the ID form takes one", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const charter = await scaffoldDocument(ws.engine, {
      type: "charter",
      initiative: "my-initiative",
      title: "Charter",
    });
    expect(charter.id).toBe("CHARTER");
    expect(charter.fileName).toBe("charter.md");
    await expect(
      scaffoldDocument(ws.engine, { type: "plan", initiative: "my-initiative", title: "x" }),
    ).rejects.toThrow(/needs a name/);
    await expect(
      scaffoldDocument(ws.engine, { type: "decision", name: "x", initiative: "my-initiative", title: "x" }),
    ).rejects.toThrow(/takes no name/);
  });

  it("leaves reports to report_issue", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    await expect(
      scaffoldDocument(ws.engine, { type: "report", initiative: "my-initiative", title: "x" }),
    ).rejects.toThrow(/report_issue/);
  });

  it("writes a plan that validates", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    await scaffoldDocument(ws.engine, {
      type: "plan",
      name: "roadmap",
      initiative: "my-initiative",
      title: "Roadmap",
      owners: ["Platform"],
      execute: true,
    });
    ws.reset();
    const result = await validateSourceCore(ws.engine);
    expect(result.issues.filter(i => i.file.includes("roadmap")).flatMap(i => i.errors)).toEqual([]);
  });
});
