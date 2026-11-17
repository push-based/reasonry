import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { recoverInitiativeManifest } from "../recover.js";
import { validate } from "../../validate/run.js";
import { InitiativeConfigSchema } from "../../../kernel/config/schema.js";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
});

afterEach(() => {
  ws.cleanup();
});

/** Absolute path to an initiative's initiative.json. */
function manifestPath(slug: string): string {
  return join(ws.sourceRoot, slug, "initiative.json");
}

/**
 * addInitiative writes a VALID manifest, so remove it to reach the "absent" state.
 * A manual on-disk removal is not observed by the cached loader → reset() afterwards.
 */
function makeAbsent(slug: string): void {
  ws.addInitiative(slug);
  rmSync(manifestPath(slug));
  ws.reset();
}

describe("recoverInitiativeManifest", () => {
  // 1 ── refuses a VALID manifest ─────────────────────────────────────────────
  it("refuses to overwrite a VALID manifest", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x"] });
    // Precondition: the loader agrees the manifest is valid.
    expect(ws.engine.manifest("my-initiative").state).toBe("valid");

    await expect(
      recoverInitiativeManifest(ws.engine, { slug: "my-initiative", domain: "d", execute: false }),
    ).rejects.toThrow(/never overwrites a valid manifest/);
  });

  // 2 ── unknown slug ─────────────────────────────────────────────────────────
  it("throws for an unknown slug", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    await expect(
      recoverInitiativeManifest(ws.engine, { slug: "ghost-initiative", domain: "d", execute: false }),
    ).rejects.toThrow(/Unknown initiative "ghost-initiative"/);
  });

  // 3 ── absent manifest, dry-run ──────────────────────────────────────────────
  it("dry-run on an absent manifest: priorState absent, no write, schema-valid content", async () => {
    makeAbsent("my-initiative");
    expect(ws.engine.manifest("my-initiative").state).toBe("absent");

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });

    expect(res.priorState).toBe("absent");
    expect(res.executed).toBe(false);

    // content is JSON and satisfies the manifest schema once the slug is injected.
    const parsed = JSON.parse(res.content);
    expect(() => InitiativeConfigSchema.parse({ slug: "my-initiative", ...parsed })).not.toThrow();

    // Nothing written to disk under a dry run — manifest still absent.
    expect(existsSync(manifestPath("my-initiative"))).toBe(false);
  });

  // 4 ── absent manifest, execute:true → valid round trip ──────────────────────
  it("execute:true on an absent manifest writes the file and the loader then reports it valid", async () => {
    makeAbsent("my-initiative");

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: true,
    });

    expect(res.executed).toBe(true);
    expect(existsSync(manifestPath("my-initiative"))).toBe(true);

    // recover clears the cache on execute; reset again to be safe before re-loading.
    ws.reset();
    expect(ws.engine.manifest("my-initiative").state).toBe("valid");
  });

  // 5 ── tag inference: deduped, sorted union across scanned docs ───────────────
  it("infers a deduped, SORTED tag vocabulary as the union across scanned documents", async () => {
    makeAbsent("my-initiative");

    // Overlapping / duplicate tags across decisions / questions / evidence,
    // plus one document with no tags at all (must still be scanned).
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/beta", "topic/alpha"],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/questions/Q-PROJ-0001-b.md",
      {
        doc_type: "question",
        id: "Q-PROJ-0001",
        title: "B",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha", "kind/x"],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/evidence/EVID-PROJ-0001-c.md",
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0001",
        title: "C",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/gamma", "topic/beta"],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/evidence/EVID-PROJ-0002-notags.md",
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0002",
        title: "No Tags",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# body",
    );

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });

    // Union of {beta,alpha} ∪ {alpha,x} ∪ {gamma,beta} ∪ {} → deduped + sorted.
    expect(res.inferredTags).toEqual(["kind/x", "topic/alpha", "topic/beta", "topic/gamma"]);
    // All four documents (including the untagged one) are counted.
    expect(res.documentsScanned).toBe(4);
    // The inferred vocab is what lands in the proposed manifest.
    expect(JSON.parse(res.content).tags).toEqual(["kind/x", "topic/alpha", "topic/beta", "topic/gamma"]);
  });

  // 6 ── adr_prefix derivation from the charter ────────────────────────────────
  it("derives the prefix from the charter's legacy adr_prefix and writes it into the manifest", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/context/charter.md",
      {
        doc_type: "charter",
        id: "CHARTER",
        title: "Charter",
        adr_prefix: "ADR-RECOV",
      },
      "# Charter",
    );
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", domain: "d", execute: false });

    expect(res.prefix).toBe("RECOV");
    expect(res.prefixSource).toBe("charter");
    expect(JSON.parse(res.content).prefix).toBe("RECOV");
    expect(res.content).not.toContain("adr_prefix");
  });

  it("refuses without a prefix from any source, and takes one from the argument", async () => {
    makeAbsent("my-initiative"); // no charter written

    await expect(
      recoverInitiativeManifest(ws.engine, { slug: "my-initiative", domain: "d", execute: false }),
    ).rejects.toThrow(/No ID prefix for "my-initiative"/);
    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "ARG",
      execute: false,
    });
    expect(res.prefixSource).toBe("argument");
    expect(JSON.parse(res.content).prefix).toBe("ARG");
  });

  // 7 ── corrupt (present-but-invalid) manifest ────────────────────────────────
  it("treats a present-but-invalid manifest as priorState invalid and replaces it on execute", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    // Corrupt the manifest with malformed JSON.
    ws.writeRaw(manifestPath("my-initiative"), "{ this is not valid json ");
    ws.reset();
    expect(ws.engine.manifest("my-initiative").state).toBe("invalid");

    const dry = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });
    expect(dry.priorState).toBe("invalid");

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: true,
    });
    expect(res.executed).toBe(true);

    ws.reset();
    expect(ws.engine.manifest("my-initiative").state).toBe("valid");
  });

  // 8 ── round-trip integrity via validate(ws.engine, "initiative") ───────────────────────
  it("round-trip: after recover+execute on an absent manifest, validate(ws.engine, 'initiative') reports the initiative clean", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/context/charter.md",
      {
        doc_type: "charter",
        id: "CHARTER",
        title: "Charter",
        adr_prefix: "ADR-RECOV",
      },
      "# Charter",
    );
    ws.writeSource(
      "my-initiative/decisions/DEC-RECOV-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-RECOV-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha"],
      },
      "# body",
    );
    ws.reset();

    await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", domain: "d", prefix: "PROJ", execute: true });
    ws.reset();

    const result = await validate(ws.engine, "initiative");

    expect(result.initiative!.totalErrors).toBe(0);
    // No error/warning issue is recorded for the recovered initiative.
    const issue = result.initiative!.issues.find(i => i.slug === "my-initiative");
    expect(issue).toBeUndefined();
  });
});
