/**
 * Scaffold a new ADR / RFC / evidence document: validate the request against the
 * initiative's manifest, mint the next ID, and project the body from the doc_type's
 * template contract. Dry-run by default.
 */

import { writeFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { today, toKebab } from "../../kernel/utils.js";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";
import { initiativeDir } from "../../kernel/config/layout.js";
import type { Engine } from "../../kernel/engine.js";
import { yamlString } from "../../kernel/md/yaml.js";
import { invalidateCache } from "./store.js";
import { invalidateIndex } from "../search/search.js";
import { MAX_MINT_ATTEMPTS, withMintLock, isEexist, scanForHighestId } from "./mint.js";
import { expectedIdPrefix, escapeForRegex } from "../../kernel/doc/constants.js";
import { initialStatus, typeBlock, typeFolder } from "../../kernel/config/types.js";

export interface ScaffoldOptions {
  type: "adr" | "rfc" | "evid";
  initiative: string;
  title: string;
  targetDir?: string;
  tags?: string[];
  domain?: string;
  layers?: string[];
  owners?: string[];
  reviewers?: string[];
  summary?: string;
  execute?: boolean;
}

export interface ScaffoldResult {
  id: string;
  fileName: string;
  filePath: string;
  content: string;
  executed: boolean;
  /**
   * True when `id` is a prediction rather than a claim on the sequence — i.e. every
   * dry run. Nothing is reserved until a document is written, so back-to-back dry
   * runs necessarily return the SAME id. Batch callers must execute one at a time.
   */
  idProvisional: boolean;
}

/**
 * Longest prefix of `kebab` that keeps `<id>-<kebab>.md` within the 255-byte filename
 * limit (NAME_MAX on macOS and Linux), cut back to a hyphen so no word is split. A long
 * title otherwise fails the write with ENAMETOOLONG. Only the filename shrinks: the
 * full title stays in frontmatter, and documents resolve by their `id` field, never by
 * the filename slug.
 */
function capSlug(kebab: string, id: string): string {
  const max = Math.max(0, 255 - Buffer.byteLength(`${id}-.md`));
  if (kebab.length <= max) return kebab; // toKebab output is ASCII, so length = bytes
  // One extra character shows whether the cut already lands on a word boundary.
  const head = kebab.slice(0, max + 1);
  const at = head.lastIndexOf("-");
  return at > 0 ? head.slice(0, at) : head.slice(0, max);
}

async function dirExistsAsync(path: string): Promise<boolean> {
  try {
    const s = await stat(path);
    return s.isDirectory();
  } catch {
    return false;
  }
}

async function scaffoldCore(engine: Engine, opts: ScaffoldOptions): Promise<ScaffoldResult> {
  const { type: docType, initiative, title } = opts;
  const tagsInput = opts.tags ?? [];
  const domain = opts.domain ?? null;
  const layersList = opts.layers ?? [];
  const ownersList = opts.owners ?? [];
  const reviewersList = opts.reviewers ?? [];
  const summary = opts.summary ?? null;
  const execute = opts.execute ?? false;

  const VALID_TYPES = ["adr", "rfc", "evid"];
  const VALID_INITIATIVES = getInitiativeSlugs(engine);
  const validationErrors: string[] = [];
  if (!VALID_TYPES.includes(docType)) validationErrors.push(`type must be one of: ${VALID_TYPES.join(", ")}`);
  if (!VALID_INITIATIVES.includes(initiative))
    validationErrors.push(`initiative must be one of: ${VALID_INITIATIVES.join(", ")}`);
  if (!title) validationErrors.push("title is required");
  // A present-but-corrupt manifest must not silently mint an ID + tags under an
  // empty fallback vocab (RFC-KI-0009 Option B — the mutation path is where minting
  // under a broken manifest is genuinely wrong). Refuse and point at the recovery tool.
  const initLoad = engine.manifest(initiative);
  if (initLoad.state === "invalid") {
    throw new Error(
      `Cannot scaffold into "${initiative}": its initiative.json is invalid (${initLoad.diagnostics.join("; ")}). Fix the manifest, or run recover_initiative.`,
    );
  }
  const initiativePrefix = initLoad.config?.prefix ?? "";
  // Tags validated against the initiative's own vocabulary (initiative.json → `tags`).
  // Explicit `tags` is preferred; the legacy `domain` + `layers` inputs are checked
  // against the same vocabulary. An initiative with no declared vocab is unconstrained.
  const vocab = initLoad.config?.tags ?? [];
  if (vocab.length) {
    if (tagsInput.length) {
      for (const t of tagsInput) {
        if (!vocab.includes(t)) validationErrors.push(`Invalid tag=${t}. Must be one of: ${vocab.join(", ")}`);
      }
    } else {
      if (domain && !vocab.includes(domain))
        validationErrors.push(`Invalid domain=${domain}. Must be one of: ${vocab.join(", ")}`);
      for (const l of layersList) {
        if (!vocab.includes(l)) validationErrors.push(`Invalid layer=${l}. Must be one of: ${vocab.join(", ")}`);
      }
    }
  }
  if (validationErrors.length) throw new Error(`Validation errors: ${validationErrors.join("; ")}`);

  // Resolved tags for the generated frontmatter: explicit tags win, else the legacy
  // domain/layers that were actually given — no `<domain>`/`<layer>` placeholders, which
  // would ship a document that fails its own tag validation.
  const finalTags: string[] = tagsInput.length
    ? tagsInput
    : [domain, ...layersList].filter((t): t is string => Boolean(t));

  const initDir = initiativeDir(engine.sourceRoot, initiative);

  function getDefaultTargetDir(): string {
    return join(initDir, typeFolder(engine.config, docType === "evid" ? "evidence" : docType) ?? docType);
  }

  // Shared derivation (kernel/doc/constants.js) — the same helper the id↔initiative
  // validate rule reads, so a minted id can never fail its own validation.
  const canonicalType = docType === "evid" ? "evidence" : docType;

  function getIdPrefix(): string {
    const start = typeBlock(engine.config, canonicalType)?.id.start ?? canonicalType.toUpperCase();
    return expectedIdPrefix(start, initiativePrefix);
  }

  function getIdPattern(): RegExp {
    // The capture group feeds scanForHighestId's sequence-number extraction.
    return new RegExp(`^${escapeForRegex(getIdPrefix())}-(\\d+)`);
  }

  // Use provided targetDir or fall back to convention. targetDir controls PLACEMENT
  // ONLY — it must never scope the ID scan (see below).
  const targetDir = opts.targetDir ?? getDefaultTargetDir();
  if (!(await dirExistsAsync(targetDir))) throw new Error(`Target directory does not exist: ${targetDir}`);

  const pattern = getIdPattern();
  const prefix = getIdPrefix();
  const kebab = toKebab(title);
  const dateStr = today();

  // Every document sits directly in its type's folder; the status is frontmatter only.
  const placementDir = targetDir;

  function tagsBlock(): string | null {
    return finalTags.length ? `tags: ${JSON.stringify(finalTags)}` : null;
  }
  function ownersLine(): string {
    return ownersList.length ? JSON.stringify(ownersList) : '["<team/org>"]';
  }
  function reviewersLine(): string {
    return reviewersList.length ? JSON.stringify(reviewersList) : "[]";
  }
  function summaryLine(): string {
    return yamlString(summary ?? "");
  }

  /**
   * `type` as the caller passes it → the `doc_type` written into the frontmatter, which
   * is also the key its template contract lives under in config. Only evidence differs
   * ("evid" in, "evidence" out); keeping one map means the scaffold cannot emit a
   * doc_type that no contract covers.
   */
  const DOC_TYPE: Record<string, string> = { adr: "adr", rfc: "rfc", evid: "evidence" };

  /**
   * Build the body from the template contract rather than from a literal here.
   *
   * A hardcoded skeleton is a second declaration of a shape the config already owns,
   * and the two had already drifted apart: the ADR literal emitted a `## Status`
   * section that `templates.adr` does not admit and phrased every prompt as a question
   * inside `## Decision`, which `templates.adr.noQuestionsIn` forbids, while the EVID
   * literal omitted the required `## Links`. Every document this tool created started
   * life failing the checker that runs on it. Projecting the contract makes that class
   * of defect unrepresentable.
   *
   * Only `required` is emitted. An optional section is optional — the author adds it
   * where it earns its place. This matters most for evidence, whose `optional` list is
   * the union of two mutually exclusive shapes (measurement vs craft reference);
   * emitting the union would hand every EVID three headings to delete, and the config
   * cannot know which kind is being written.
   *
   * Sections ship empty. What belongs under each heading is a review-time judgement
   * that lives in the body guides, and a prompt duplicated here would drift from them
   * exactly as the old literals drifted from the contract.
   */
  function generate(id: string): string {
    const docTypeValue = DOC_TYPE[docType];
    const tags = tagsBlock();
    const tagsSection = tags ? `\n${tags}` : "";
    const required = typeBlock(engine.config, docTypeValue)?.template?.required ?? [];
    const sections = required.map(s => `## ${s}\n`).join("\n");
    return `---\ndoc_type: ${docTypeValue}\nid: ${id}\ntitle: ${yamlString(title)}\nsummary: ${summaryLine()}\nstatus: ${initialStatus(engine.config, docTypeValue) ?? "draft"}\ninitiative: ${yamlString(initiative)}${tagsSection}\nowners: ${ownersLine()}\nreviewers: ${reviewersLine()}\ndate: ${dateStr}\nlinks: []\n---\n\n# ${id}: ${title}\n\n${sections}`;
  }

  // Mint from the highest ID across the WHOLE initiative, never the placement dir.
  // Scoping this scan to targetDir mints a colliding ID whenever the caller aims at a
  // subtree that does not already hold the highest-numbered doc — scaffolding into an
  // empty `decisions/proposed/` restarted the sequence at 0001 and silently collided
  // with the accepted 0001. initDir is the strict superset of the type folders
  // (decisions/{draft,proposed,accepted,archived}, proposals/, evidence/), so a doc
  // misfiled outside the conventional subdirs still holds its number.
  //
  // `floor` lets a retry resume ABOVE a number we just found taken, which guarantees
  // the retry loop terminates even if the scan somehow cannot see the winning file.
  async function mint(floor: number): Promise<ScaffoldResult & { num: number }> {
    const highest = Math.max(await scanForHighestId(initDir, pattern), floor);
    const num = highest + 1;
    const id = `${prefix}-${String(num).padStart(4, "0")}`;
    const slug = capSlug(kebab, id);
    const fileName = slug ? `${id}-${slug}.md` : `${id}.md`;
    const content = generate(id);
    return { id, fileName, filePath: join(placementDir, fileName), content, executed: false, idProvisional: true, num };
  }

  // A dry run reads but never writes, so its ID is a prediction that reserves nothing:
  // two previews in a row return the SAME id, and only an executed scaffold advances
  // the sequence. Deliberate — reserving on preview would burn an ID every time a
  // caller previewed and walked away, and the sequence would stop being a pure
  // function of what is on disk.
  if (!execute) {
    const { num: _num, ...preview } = await mint(0);
    return preview;
  }

  // Serialize the scan→write section (see withMintLock) and write exclusively, so a
  // racing writer costs us a retry instead of a lost document.
  return withMintLock(async () => {
    await mkdir(placementDir, { recursive: true });
    let floor = 0;
    for (let attempt = 0; attempt < MAX_MINT_ATTEMPTS; attempt++) {
      const { num, ...candidate } = await mint(floor);
      try {
        // `wx` fails rather than truncating if the path appeared since the scan.
        await writeFile(candidate.filePath, candidate.content, { encoding: "utf-8", flag: "wx" });
        return { ...candidate, executed: true, idProvisional: false };
      } catch (err) {
        if (!isEexist(err)) throw err;
        floor = num;
      }
    }
    throw new Error(
      `Could not mint a free ${prefix} ID for "${title}" after ${MAX_MINT_ATTEMPTS} attempts — ` +
        `another writer is racing this scaffold, or the initiative tree is inconsistent (run validate).`,
    );
  });
}

export async function scaffoldDocument(engine: Engine, opts: ScaffoldOptions): Promise<ScaffoldResult> {
  const result = await scaffoldCore(engine, opts);
  if (result.executed) {
    invalidateCache(engine);
    invalidateIndex(engine);
  }
  return result;
}
