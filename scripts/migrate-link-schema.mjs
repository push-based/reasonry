#!/usr/bin/env node
// ── migrate-link-schema.mjs ──────────────────────────────────────────────────
//
// Migrates document FRONTMATTER from the ten-type typed-link schema to the
// flat schema. Bodies are never touched.
//
//   FROM: links: { related, evidence, depends_on, resolves, resolved_by,
//                  absorbs, absorbed_by, supersedes, refined_by,
//                  partially_superseded_by }
//         superseded_by: "ID"          (top-level scalar)
//
//   TO:   links: [ID, ID]              (flat, untyped)
//         succeeded_by: [ID]           (top-level)
//         resolves: [ID]               (top-level)
//         refined_by: [ID]             (top-level, LOSER-SIDE — per D6, deliberately
//                                       NOT inverted to `refines`)
//
// THREE top-level fields, not four. `resolved_by` does NOT survive anywhere.
//
// Per-document transform (A = the document being transformed):
//
//   links:        sorted-unique( links.related ∪ links.evidence ), or the
//                 existing flat array when the document is already flat
//   succeeded_by: sorted-unique( superseded_by(A)                      [scalar]
//                              ∪ links.absorbed_by(A)
//                              ∪ links.partially_superseded_by(A)
//                              ∪ { B : links.supersedes(B) ∋ A }       [cross-file]
//                              ∪ { B : links.absorbs(B) ∋ A } )        [cross-file]
//   resolves:     links.resolves(A)       promoted as-is (order preserved)
//   refined_by:   links.refined_by(A)     promoted as-is (order preserved, D6)
//   DROPPED:      links.depends_on        per D1 — logged, never silent
//   SPLIT:        links.resolved_by       per D7 — see below
//   CONSUMED:     links.supersedes, links.absorbs — removed from A, folded into
//                 the TARGET's succeeded_by (may be a different initiative)
//
// ── `links.resolved_by` disposal — split by pairing (D7) ────────────────────
//
// The obvious readings are both wrong. Promoting it to a top-level
// `resolved_by:` looks lossless but is not: `graph.ts` has readers for
// `succeeded_by`, `resolves` and `refined_by` and NONE for `resolved_by`, and
// `BaseFrontmatterSchema` is `.passthrough()`, so a promoted key parses,
// validates clean, and contributes zero edges — the data is on disk and
// invisible. Auto-inverting to `resolves` on the target is forbidden by D7,
// because every unpaired case in the real corpora is bad data.
//
// So each `A resolved_by T` entry is classified:
//
//   PAIRED   — T carries `resolves ∋ A` (as `links.resolves` or, once
//              migrated, top-level `resolves`). The forward edge already
//              exists on T, so the reverse key is pure redundancy: the key is
//              DROPPED and the pair is logged under `resolvedByConsumed`.
//              Nothing is lost — the edge survives on T.
//   UNPAIRED — no forward edge exists anywhere in the corpus (including when T
//              is not in the corpus at all, so pairing cannot be established).
//              Inverting would INVENT an edge. The whole document is REFUSED:
//              left byte-identical on disk, counted in `filesUnsafe`, and
//              reported under `needsHumanDecision` with T's doc_type and
//              status. One unpaired entry refuses the document even if its
//              other entries are paired — a partial migration would drop the
//              paired keys and strand the rest.
//
// ── One spec gap, resolved here (see __fixtures__/migration/README.md) ──────
//
//  Empty top-level fields are OMITTED, not emitted as `[]`. `links:` is the
//  one exception — it is emitted unconditionally on every migrated document
//  (as `links: []` when empty), including documents that never carried a
//  `links:` key, because it is the direct structural replacement for the
//  `related`/`evidence` sub-keys and something must occupy that anchor.
//
// ── Hard constraint: NO PARSE-AND-RESERIALIZE (ADR-KI-0006) ─────────────────
//
// Three incompatible YAML array shapes coexist for the same logical field
// (inline flow, unquoted block list, multi-line flow with a trailing comma),
// key ordering varies across 30+ distinct orderings, and nine documents carry
// comments inside their `links:` block that a `yaml.dump()` would silently
// eat. So: gray-matter READS and computes; WRITES are targeted line-range
// splices. Every line outside a spliced region is preserved byte-for-byte,
// and the entire document body is preserved byte-for-byte unconditionally.
//
// ── Safety model ────────────────────────────────────────────────────────────
//
// Two passes. Pass 1 is fully read-only: it parses every document, builds the
// global cross-file model, computes every splice, and emits the report. Pass 2
// (only under --execute) applies the already-computed splices. Compute and
// write never interleave, so a mid-run failure cannot leave the corpus in a
// half-transformed state that depends on file ordering.
//
// Idempotent: an already-flat document whose computed values match its current
// values is skipped outright — no splice is even planned for it — so a second
// run produces a byte-identical corpus.
//
// Usage:
//   node scripts/migrate-link-schema.mjs <corpus-root> [--execute] [--report <path>]
//   node scripts/migrate-link-schema.mjs --self-test
//
// Dry-run by DEFAULT (house convention). Pass --execute to write.
//
// Reports: <report-path>.json and <report-path>.md. Default report path is
// <corpus-root>/../../migrate-link-schema-report.{json,md}.

import { readFile, writeFile, readdir } from "node:fs/promises";
import { join, relative, resolve, basename } from "node:path";
import matter from "gray-matter";

// ── Vocabulary ───────────────────────────────────────────────────────────────

/** Every sub-key legal under the old `links:` mapping. Anything else is a
 *  stray key: the migrator refuses the file rather than guessing. */
const KNOWN_LINK_SUBKEYS = new Set([
  "related",
  "evidence",
  "depends_on",
  "resolves",
  "resolved_by",
  "absorbs",
  "absorbed_by",
  "supersedes",
  "refined_by",
  "partially_superseded_by",
]);

/** Sub-keys merged into the flat `links:` array. */
const MERGED_INTO_LINKS = ["related", "evidence"];

/** Sub-keys that contribute to the SUBJECT's own `succeeded_by`. */
const SELF_SUCCESSION_SUBKEYS = ["absorbed_by", "partially_superseded_by"];

/** Sub-keys consumed from the source and folded into the TARGET's `succeeded_by`. */
const FORWARD_SUCCESSION_SUBKEYS = ["supersedes", "absorbs"];

/** The distinct RELATIONS that `succeeded_by` flattens together. Two source
 *  fields naming the same relation from opposite ends (`absorbed_by` on the
 *  loser and `absorbs` on the winner) are a redundant confirmation, not a lost
 *  distinction. Two different relations on one document ARE a lost distinction
 *  (D4) and get their own report section. */
const SUCCESSION_KIND = {
  "superseded_by (top-level scalar)": "reversal",
  "links.supersedes": "reversal",
  "links.absorbed_by": "absorption",
  "links.absorbs": "absorption",
  "links.partially_superseded_by": "partial supersession",
};

/** Top-level keys this migrator owns: it removes any existing occurrence from
 *  the frontmatter. `resolved_by` is in this list for REMOVAL only — a
 *  document that already carries a top-level `resolved_by:` (from an earlier
 *  build of this migrator) has it stripped like any other legacy shape. */
const MANAGED_TOP_LEVEL_KEYS = ["succeeded_by", "resolves", "refined_by", "resolved_by"];

/** Top-level keys this migrator EMITS. Order here is the emission order.
 *  `resolved_by` is deliberately absent: it is dropped when paired and refuses
 *  the document when unpaired, so no document ever grows one. */
const EMITTED_TOP_LEVEL_KEYS = ["succeeded_by", "resolves", "refined_by"];

/** Field names that cease to exist post-migration. A comment naming one of
 *  these is stale by construction. `resolves` and `refined_by` survive
 *  (promoted to top level) and are deliberately absent; `resolved_by` does NOT
 *  survive in any form (dropped when paired, refuses the document when
 *  unpaired), so it belongs here. */
const DEAD_FIELD_NAMES = [
  "related",
  "evidence",
  "depends_on",
  "absorbs",
  "absorbed_by",
  "supersedes",
  "partially_superseded_by",
  "superseded_by",
  "resolved_by",
];

/** A file with no opening `---` is not a document at all (READMEs, notes).
 *  Skipped and counted separately — an unsafe count must mean "this IS a
 *  document and the migrator refused it", or the human gate learns to ignore it. */
const NOT_A_DOCUMENT = "no frontmatter block — not a document, skipped";

const UNSAFE = {
  NO_CLOSE_DELIM: "frontmatter has no closing `---` delimiter",
  PARSE_FAILED: "gray-matter could not parse the frontmatter",
  STRAY_LINK_SUBKEY: "unknown sub-key under `links:` — refusing to guess; no splice planned",
  LINKS_NOT_MAPPING: "`links:` is neither a mapping nor a sequence",
  NO_LINKS_BLOCK: "document carries legacy link data but no locatable `links:` block",
  SUPERSEDED_BY_NOT_SCALAR: "top-level `superseded_by:` is not a single-line scalar",
  ANCHOR_INSIDE_REMOVAL: "the insertion anchor falls inside a region being removed",
  NO_ANCHOR: "no `status:` line and no `links:` block to anchor new top-level keys against",
  ID_NOT_STRING: "a link array contains a non-string entry",
  RESOLVED_BY_UNPAIRED:
    "`links.resolved_by` names a target that carries no matching forward `resolves` — dropping it " +
    "would lose the edge and inverting it would invent one (D7 forbids auto-inversion). Document " +
    "refused whole and left byte-identical; see needsHumanDecision",
  FOLD_TARGET_REFUSED:
    "a forward succession key here folds into a document that was itself refused — migrating this " +
    "one would consume the key while the target never gains the matching `succeeded_by`, silently " +
    "destroying the edge. Refused so the pair stays consistent; fix the target and re-run",
};

// ── Small utilities ──────────────────────────────────────────────────────────

const sortedUnique = ids => [...new Set(ids)].sort();

/** Dedupe preserving first-seen order — used for the "as-is" promotions
 *  (`resolves`, `refined_by`, `resolved_by`) where the spec says the value is
 *  carried through unchanged. */
const orderedUnique = ids => [...new Set(ids)];

const arraysEqual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Normalize a frontmatter link value into a string array.
 *  `null`/absent → []; a bare string → [string] (a real shape in the wild). */
function toIdArray(value) {
  if (value === undefined || value === null) return { ids: [], coerced: false, bad: [] };
  if (typeof value === "string") return { ids: [value], coerced: true, bad: [] };
  if (!Array.isArray(value)) return { ids: [], coerced: false, bad: [value] };
  const ids = [];
  const bad = [];
  for (const entry of value) {
    if (typeof entry === "string") ids.push(entry);
    else bad.push(entry);
  }
  return { ids, coerced: false, bad };
}

/** IDs in this corpus are `[A-Za-z0-9._-]+` and need no YAML quoting. Anything
 *  else gets double-quoted defensively (and reported) rather than emitted raw. */
const SAFE_UNQUOTED = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const quoteId = id => (SAFE_UNQUOTED.test(id) ? id : JSON.stringify(id));
const emitArray = (key, ids) => `${key}: [${ids.map(quoteId).join(", ")}]`;

const LINKS_HEADING_RE = /^##\s+Links\s*$/gim;

// ── Frontmatter line-range analysis (no reserialize) ─────────────────────────

/** Split the raw file into lines such that `lines.join("\n")` is byte-identical
 *  to the input, then locate the frontmatter delimiters. */
function locateFrontmatter(raw) {
  const lines = raw.split("\n");
  if (!/^---[ \t]*\r?$/.test(lines[0] ?? "")) {
    return { ok: false, notADocument: true, reason: NOT_A_DOCUMENT, lines };
  }
  for (let i = 1; i < lines.length; i++) {
    if (/^---[ \t]*\r?$/.test(lines[i])) {
      return { ok: true, lines, fmStart: 1, fmEnd: i };
    }
  }
  return { ok: false, reason: UNSAFE.NO_CLOSE_DELIM, lines };
}

const stripCR = line => line.replace(/\r$/, "");
const isBlank = line => /^[ \t]*\r?$/.test(line);
const isIndented = line => /^[ \t]/.test(line);
const isColZeroComment = line => line.startsWith("#");

/** Index of the top-level (column-0) key line `<key>:` within [fmStart, fmEnd),
 *  or -1. Only the FIRST occurrence is returned; duplicate top-level keys are
 *  invalid YAML and gray-matter would already have collapsed them. */
function findTopLevelKey(lines, fmStart, fmEnd, key) {
  const re = new RegExp(`^${key}:`);
  for (let i = fmStart; i < fmEnd; i++) {
    if (re.test(lines[i])) return i;
  }
  return -1;
}

/** Exclusive end index of the block owned by the top-level key at `start`.
 *  A block extends over every following indented line; blank lines are only
 *  absorbed when further indented content follows before the next column-0
 *  key, so a blank separator line before the next key stays outside. */
function blockEnd(lines, start, fmEnd) {
  let j = start + 1;
  while (j < fmEnd) {
    if (isBlank(lines[j])) {
      let k = j;
      while (k < fmEnd && isBlank(lines[k])) k++;
      if (k < fmEnd && isIndented(lines[k])) {
        j = k;
        continue;
      }
      break;
    }
    if (isIndented(lines[j])) {
      j++;
      continue;
    }
    break;
  }
  return j;
}

/** Column-0 comment lines immediately following `from`, whether or not they run
 *  to the end of the frontmatter. `absorbed` is true only for the tail case —
 *  when nothing but blanks follows, the comments unambiguously belong to the
 *  block that precedes them and are moved with it. Otherwise ownership is
 *  ambiguous (the comment may introduce the NEXT key), so they are left exactly
 *  where they are — but still reported, never silently preserved. */
function trailingComments(lines, from, fmEnd) {
  let t = from;
  const idx = [];
  while (t < fmEnd && isColZeroComment(lines[t])) {
    idx.push(t);
    t++;
  }
  for (let k = t; k < fmEnd; k++) {
    if (!isBlank(lines[k])) return { indices: idx, end: from, absorbed: false };
  }
  return { indices: idx, end: t, absorbed: true };
}

/** Column-0 comment lines immediately PRECEDING `before`, scanning backwards
 *  and stopping at the first non-comment line (a blank line ends the run too).
 *
 *  This is what makes comment detection RE-ENTRANT. The splice re-emits every
 *  comment it owns on its own line immediately above `links:`, so on a second
 *  run those comments sit ABOVE the key — invisible to any forward-only scan.
 *  Without this backward scan the report empties itself on the second run, and
 *  the report is the human gate. */
function leadingComments(lines, before, fmStart) {
  let s = before;
  while (s > fmStart && isColZeroComment(lines[s - 1])) s--;
  const idx = [];
  for (let i = s; i < before; i++) idx.push(i);
  return { indices: idx, start: s };
}

/**
 * Index of the `#` that opens a YAML comment on `line`, or -1.
 *
 * A `#` opens a comment only at the start of the line or after whitespace, and
 * only outside a quoted scalar — `related: ["A#B"]` carries no comment. Used
 * for BOTH whole-line comments (everything before the `#` is whitespace) and
 * inline trailing ones (`related: ["X"] # note`), which a `/^[ \t]*#/` test
 * misses entirely and the splice would then delete unreported.
 */
function findCommentStart(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inSingle) {
      if (ch === "'") {
        if (line[i + 1] === "'") i++;
        else inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === "\\") i++;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === "#" && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) return i;
  }
  return -1;
}

// ── Comment classification ───────────────────────────────────────────────────

const namesDeadField = text => DEAD_FIELD_NAMES.some(f => new RegExp(`\\b${f}\\b`).test(text));

/**
 * Classify one comment line found in (or attached to) a `links:` block and
 * propose its rewrite.
 *
 * Comments are never silently preserved and never silently deleted. Known
 * stale texts are rewritten to describe the new schema; anything else is
 * carried through verbatim and flagged for a human. Every comment is reported
 * either way.
 */
function classifyComment(line) {
  const text = stripCR(line);
  const body = text.replace(/^[ \t]*/, "");

  // Rule A — the `superseded_by` field note. The rename superseded_by →
  // succeeded_by is mechanical and unambiguous when no other dead field is
  // named in the same comment.
  if (
    /\bsuperseded_by\b/.test(body) &&
    !DEAD_FIELD_NAMES.filter(f => f !== "superseded_by").some(f => new RegExp(`\\b${f}\\b`).test(body))
  ) {
    return {
      rule: "rename-superseded-by",
      stale: true,
      rewritten: true,
      needsHuman: false,
      original: body,
      proposed: body.replace(/\bsuperseded_by\b/g, "succeeded_by"),
      note: "`superseded_by` (scalar) becomes `succeeded_by` (list); mechanical token rename.",
    };
  }

  // Rule B — names a dead field but has no mechanical successor. Carried
  // through verbatim; the human decides whether it becomes prose or goes away.
  //
  // The "on resolution, add resolved_by / absorbed_by pointing to the settling
  // ADR" note lands here. An earlier build rewrote it to keep the `resolved_by`
  // clause, on the theory that `resolved_by` survived as a top-level field. It
  // does not (see the header): post-migration the settling ADR carries
  // `resolves`, and the RFC carries nothing. Rewriting the note to name the
  // surviving field would silently move the instruction to a DIFFERENT
  // document — a direction flip, not a token rename — so it is flagged instead.
  if (namesDeadField(body)) {
    return {
      rule: "unclassified-stale",
      stale: true,
      rewritten: false,
      needsHuman: true,
      original: body,
      proposed: body,
      note:
        "Names a field that ceases to exist, but no mechanical rewrite exists — the distinction the comment " +
        "explains has no successor once the sub-keys merge into one untyped list. Carried through verbatim; " +
        "delete it or restate it as informal prose.",
    };
  }

  return {
    rule: "not-stale",
    stale: false,
    rewritten: false,
    needsHuman: false,
    original: body,
    proposed: body,
    note: "Names no dead field; carried through unchanged.",
  };
}

// ── Pass 1a: read + structural analysis of one document ──────────────────────

function analyzeDocument(raw, relPath, initiative) {
  const doc = {
    relPath,
    initiative,
    raw,
    unsafe: [],
    linksComments: [],
    droppedDependsOn: [],
    coercions: [],
  };

  const loc = locateFrontmatter(raw);
  doc.lines = loc.lines;
  if (!loc.ok) {
    if (loc.notADocument) doc.notADocument = loc.reason;
    else doc.unsafe.push(loc.reason);
    return doc;
  }
  doc.fmStart = loc.fmStart;
  doc.fmEnd = loc.fmEnd;

  let parsed;
  try {
    parsed = matter(raw);
  } catch (err) {
    doc.unsafe.push(`${UNSAFE.PARSE_FAILED}: ${err.message}`);
    return doc;
  }
  const data = parsed.data ?? {};
  doc.data = data;
  doc.id = typeof data.id === "string" ? data.id : null;
  doc.docType = typeof data.doc_type === "string" ? data.doc_type : null;
  doc.status = typeof data.status === "string" ? data.status : null;
  // Directory-derived initiative wins; the frontmatter field is the fallback
  // for corpora laid out without per-initiative directories.
  if (!doc.initiative && typeof data.initiative === "string") doc.initiative = data.initiative;

  // "## Links" body sections: counted, reported, never removed. Deciding
  // whether they should go is a separate judgement pass.
  doc.linksBodySections = [...parsed.content.matchAll(LINKS_HEADING_RE)].length;

  // ── locate the links: block ────────────────────────────────────────────
  const { lines, fmStart, fmEnd } = loc;
  const linksIdx = findTopLevelKey(lines, fmStart, fmEnd, "links");
  if (linksIdx !== -1) {
    const valueEnd = blockEnd(lines, linksIdx, fmEnd);
    const tail = trailingComments(lines, valueEnd, fmEnd);
    const lead = leadingComments(lines, linksIdx, fmStart);

    // Four comment sites, all reported. The first three sit inside the region
    // the splice replaces and are re-emitted above the new `links:` line; the
    // fourth is left exactly where it is because its ownership is ambiguous.
    const sites = [];
    for (const i of lead.indices) sites.push({ index: i, position: "before-links-block", moved: true });
    for (let i = linksIdx; i < valueEnd; i++) {
      const text = stripCR(lines[i]);
      const at = findCommentStart(text);
      if (at === -1) continue;
      const whole = /^[ \t]*$/.test(text.slice(0, at));
      sites.push({
        index: i,
        position: whole ? "inside-links-block" : "inline-in-links-block",
        moved: true,
        text: text.slice(at),
      });
    }
    for (const i of tail.indices) {
      sites.push({
        index: i,
        position: tail.absorbed ? "attached-after-links-block" : "after-links-block",
        moved: tail.absorbed,
      });
    }
    sites.sort((a, b) => a.index - b.index);

    doc.linksBlock = {
      // The removal region starts at the first leading comment, not at the
      // `links:` key line: comments the splice re-emits must also be consumed,
      // or a second run duplicates them.
      leadingStart: lead.start,
      start: linksIdx,
      valueEnd,
      end: tail.absorbed ? tail.end : valueEnd,
      commentSites: sites,
    };

    for (const site of sites) {
      const classified = classifyComment(site.text ?? lines[site.index]);
      doc.linksComments.push({
        line: site.index + 1,
        position: site.position,
        moved: site.moved,
        ...classified,
        // A comment left in place cannot be rewritten — saying otherwise would
        // report a change the splice never makes. Flag it for a human instead.
        ...(site.moved
          ? {}
          : {
              rewritten: false,
              proposed: classified.original,
              needsHuman: classified.stale,
              note:
                classified.note +
                " Left byte-identical where it sits: a column-0 comment between the `links:` block and the " +
                "next key may belong to either, so the migrator will not move or rewrite it.",
            }),
      });
    }
  }

  // ── locate the top-level superseded_by scalar ──────────────────────────
  const supIdx = findTopLevelKey(lines, fmStart, fmEnd, "superseded_by");
  if (supIdx !== -1) {
    const end = blockEnd(lines, supIdx, fmEnd);
    if (end !== supIdx + 1) doc.unsafe.push(UNSAFE.SUPERSEDED_BY_NOT_SCALAR);
    doc.supersededByBlock = { start: supIdx, end };
  }

  // ── locate any pre-existing managed top-level keys ─────────────────────
  doc.managedBlocks = {};
  for (const key of MANAGED_TOP_LEVEL_KEYS) {
    const idx = findTopLevelKey(lines, fmStart, fmEnd, key);
    if (idx !== -1) doc.managedBlocks[key] = { start: idx, end: blockEnd(lines, idx, fmEnd) };
  }

  doc.statusIdx = findTopLevelKey(lines, fmStart, fmEnd, "status");

  // ── read link values ───────────────────────────────────────────────────
  const links = data.links;
  doc.linksIsArray = Array.isArray(links);
  doc.sub = {};
  if (doc.linksIsArray) {
    const { ids, bad } = toIdArray(links);
    doc.flatLinks = ids;
    if (bad.length) doc.unsafe.push(`${UNSAFE.ID_NOT_STRING} (links)`);
  } else if (links === undefined || links === null) {
    doc.flatLinks = null;
  } else if (typeof links === "object") {
    doc.flatLinks = null;
    for (const [key, value] of Object.entries(links)) {
      if (!KNOWN_LINK_SUBKEYS.has(key)) {
        doc.unsafe.push(`${UNSAFE.STRAY_LINK_SUBKEY} (\`${key}\`)`);
        continue;
      }
      const { ids, coerced, bad } = toIdArray(value);
      if (coerced) doc.coercions.push({ subkey: key, note: "scalar string coerced to a single-entry list" });
      if (bad.length) doc.unsafe.push(`${UNSAFE.ID_NOT_STRING} (links.${key})`);
      doc.sub[key] = ids;
    }
  } else {
    doc.unsafe.push(UNSAFE.LINKS_NOT_MAPPING);
    doc.flatLinks = null;
  }

  doc.existing = {};
  for (const key of MANAGED_TOP_LEVEL_KEYS) {
    const { ids, coerced, bad } = toIdArray(data[key]);
    if (coerced) doc.coercions.push({ subkey: key, note: "scalar string coerced to a single-entry list" });
    if (bad.length) doc.unsafe.push(`${UNSAFE.ID_NOT_STRING} (${key})`);
    doc.existing[key] = ids;
  }
  doc.supersededByScalar = typeof data.superseded_by === "string" ? data.superseded_by : null;

  const hasLegacySubkeys = Object.keys(doc.sub).length > 0;
  doc.isLegacy =
    hasLegacySubkeys || doc.supersededByScalar !== null || (links !== undefined && links !== null && !doc.linksIsArray);

  return doc;
}

// ── Pass 1b: the global model ────────────────────────────────────────────────

/**
 * Resolve a bare link id as seen FROM `fromDoc`.
 *
 * Keyed by `initiative/id`, never bare id: CHARTER / CONTEXT-GLOSSARY /
 * PLAN-ROADMAP / CHANGELOG are per-initiative conventions, not globally unique.
 * Same-initiative wins; otherwise a globally unique match is accepted; an
 * ambiguous cross-initiative bare id resolves to nothing and is reported
 * rather than silently bound to whichever file happened to be indexed last.
 */
function resolveId(model, fromDoc, id) {
  const local = model.byKey.get(`${fromDoc.initiative}/${id}`);
  if (local) return { doc: local, how: "same-initiative" };
  const candidates = model.byBareId.get(id) ?? [];
  if (candidates.length === 1) return { doc: candidates[0], how: "unique-global" };
  if (candidates.length > 1) return { doc: null, how: "ambiguous", candidates };
  return { doc: null, how: "not-in-corpus" };
}

function buildModel(docs) {
  const model = {
    docs,
    byKey: new Map(),
    byBareId: new Map(),
    duplicateKeys: [],
    nonUniqueIds: [],
    nonUniqueIdReferences: [],
    unresolvedFolds: [],
    ambiguousFolds: [],
  };

  for (const doc of docs) {
    if (!doc.id) continue;
    const key = `${doc.initiative}/${doc.id}`;
    if (model.byKey.has(key)) {
      model.duplicateKeys.push({ key, files: [model.byKey.get(key).relPath, doc.relPath] });
      continue;
    }
    model.byKey.set(key, doc);
    if (!model.byBareId.has(doc.id)) model.byBareId.set(doc.id, []);
    model.byBareId.get(doc.id).push(doc);
  }

  for (const [id, list] of model.byBareId) {
    if (list.length > 1) {
      model.nonUniqueIds.push({ id, keys: list.map(d => `${d.initiative}/${d.id}`), files: list.map(d => d.relPath) });
    }
  }
  const nonUnique = new Set(model.nonUniqueIds.map(e => e.id));

  // ── cross-file succession folds ────────────────────────────────────────
  // B's forward edge (links.supersedes / links.absorbs) becomes the TARGET's
  // succeeded_by. The target may live in a different initiative directory.
  for (const doc of docs) {
    doc.foldContributions = doc.foldContributions ?? [];
  }
  for (const source of docs) {
    if (source.notADocument || source.unsafe.length) continue;
    for (const subkey of FORWARD_SUCCESSION_SUBKEYS) {
      for (const targetId of source.sub[subkey] ?? []) {
        const r = resolveId(model, source, targetId);
        if (!r.doc) {
          const record = {
            source: source.relPath,
            sourceId: source.id,
            subkey,
            targetId,
            reason: r.how,
            candidates: (r.candidates ?? []).map(d => d.relPath),
          };
          if (r.how === "ambiguous") model.ambiguousFolds.push(record);
          else model.unresolvedFolds.push(record);
          continue;
        }
        r.doc.foldContributions.push({
          successorId: source.id,
          via: subkey,
          from: source.relPath,
          crossInitiative: r.doc.initiative !== source.initiative,
        });
      }
    }
  }

  // ── every reference to a non-unique bare id, and where it resolved ─────
  for (const doc of docs) {
    if (doc.notADocument || doc.unsafe.length) continue;
    const allRefs = [
      ...Object.values(doc.sub).flat(),
      ...(doc.flatLinks ?? []),
      ...MANAGED_TOP_LEVEL_KEYS.flatMap(k => doc.existing[k] ?? []),
      ...(doc.supersededByScalar ? [doc.supersededByScalar] : []),
    ];
    for (const id of new Set(allRefs)) {
      if (!nonUnique.has(id)) continue;
      const r = resolveId(model, doc, id);
      model.nonUniqueIdReferences.push({
        from: doc.relPath,
        fromInitiative: doc.initiative,
        id,
        resolvedTo: r.doc ? r.doc.relPath : null,
        resolvedKey: r.doc ? `${r.doc.initiative}/${r.doc.id}` : null,
        how: r.how,
      });
    }
  }

  return model;
}

// ── Pass 1c: compute the target frontmatter for one document ─────────────────

function computeTarget(doc, model = null) {
  const sub = doc.sub;
  // successor id -> Map of "contributing source field label" -> relation kind
  const provenance = new Map();

  const addSuccessor = (id, field, label = field) => {
    if (!provenance.has(id)) provenance.set(id, new Map());
    provenance.get(id).set(label, SUCCESSION_KIND[field] ?? null);
  };

  // links = sorted-unique( related ∪ evidence ), or the existing flat array.
  //
  // Keyed off the SHAPE of `links:`, never off `doc.isLegacy`. A document can
  // be flat already and still carry a legacy top-level `superseded_by:` scalar
  // — both shapes are schema-legal during the transition window — and keying
  // off `isLegacy` there reads the (empty) sub-key map and wipes the array.
  const linkParts = [];
  const dupSeen = new Set();
  const duplicatesRemoved = [];
  const sources = doc.linksIsArray ? [["links", doc.flatLinks ?? []]] : MERGED_INTO_LINKS.map(k => [k, sub[k] ?? []]);
  for (const [field, ids] of sources) {
    for (const id of ids) {
      if (dupSeen.has(id)) {
        duplicatesRemoved.push({ id, field });
        continue;
      }
      dupSeen.add(id);
      linkParts.push(id);
    }
  }
  const links = sortedUnique(linkParts);

  // succeeded_by
  if (doc.supersededByScalar) addSuccessor(doc.supersededByScalar, "superseded_by (top-level scalar)");
  for (const key of SELF_SUCCESSION_SUBKEYS) {
    for (const id of sub[key] ?? []) addSuccessor(id, `links.${key}`);
  }
  for (const c of doc.foldContributions ?? []) {
    addSuccessor(
      c.successorId,
      `links.${c.via}`,
      `links.${c.via} on ${c.successorId}${c.crossInitiative ? " (cross-initiative)" : ""}`,
    );
  }
  for (const id of doc.existing.succeeded_by ?? []) addSuccessor(id, "existing succeeded_by");
  const succeededBy = sortedUnique([...provenance.keys()]);

  // as-is promotions: order preserved, deduped
  const resolves = orderedUnique([...(doc.existing.resolves ?? []), ...(sub.resolves ?? [])]);
  const refinedBy = orderedUnique([...(doc.existing.refined_by ?? []), ...(sub.refined_by ?? [])]);

  // resolved_by: classified per entry, emitted nowhere. See the header.
  const resolvedByEntries = [];
  for (const id of orderedUnique([...(doc.existing.resolved_by ?? []), ...(sub.resolved_by ?? [])])) {
    const r = model ? resolveId(model, doc, id) : { doc: null, how: "no-model" };
    const forward = r.doc ? [...(r.doc.sub.resolves ?? []), ...(r.doc.existing?.resolves ?? [])] : [];
    resolvedByEntries.push({
      id,
      paired: Boolean(doc.id) && forward.includes(doc.id),
      resolution: r.how,
      targetDocType: r.doc ? r.doc.docType : null,
      targetStatus: r.doc ? r.doc.status : null,
      targetFile: r.doc ? r.doc.relPath : null,
    });
  }

  const dependsOnDropped = sub.depends_on ?? [];

  return {
    links,
    succeeded_by: succeededBy,
    resolves,
    refined_by: refinedBy,
    resolvedByEntries,
    resolvedByConsumed: resolvedByEntries.filter(e => e.paired),
    resolvedByUnpaired: resolvedByEntries.filter(e => !e.paired),
    provenance,
    duplicatesRemoved,
    dependsOnDropped,
    hasLinksAnchor: Boolean(doc.linksBlock),
  };
}

/** Per-successor provenance, flattened for the report: which source field(s)
 *  produced each entry of `succeeded_by`, and which relation each expressed. */
const provenanceRows = target =>
  target.succeeded_by.map(id => ({
    successor: id,
    sourceFields: [...target.provenance.get(id).keys()].sort(),
    relations: [...new Set([...target.provenance.get(id).values()].filter(Boolean))].sort(),
  }));

/** The distinct relations a document's whole `succeeded_by` array flattens. */
const succeededByRelations = target =>
  [...new Set([...target.provenance.values()].flatMap(m => [...m.values()]).filter(Boolean))].sort();

/** True when the document is already in the target shape AND its computed
 *  values match what is already on disk — the idempotency short-circuit. */
function isNoOp(doc, target) {
  if (doc.isLegacy) return false;
  // `links:` is emitted unconditionally, so a document without one must gain it.
  if (!doc.linksBlock) return false;
  if (!doc.linksIsArray) return false;
  if (!arraysEqual(target.links, doc.flatLinks ?? [])) return false;
  for (const key of EMITTED_TOP_LEVEL_KEYS) {
    if (!arraysEqual(target[key], doc.existing[key] ?? [])) return false;
  }
  // A top-level `resolved_by:` left by an earlier build must be dropped.
  if ((doc.existing.resolved_by ?? []).length > 0) return false;
  if (doc.linksComments.some(c => c.rewritten && c.proposed !== c.original)) return false;
  return true;
}

// ── Pass 1d: compute the splice (still no writes) ────────────────────────────

/**
 * Build the post-migration file content by targeted line replacement.
 *
 * Regions removed/replaced: the `links:` block (plus its attached trailing
 * comments), the top-level `superseded_by:` line, and any pre-existing managed
 * top-level key. New managed keys are inserted immediately after the `status:`
 * line — matching where `addSupersededBy` already inserts.
 *
 * Every other line, and the whole body, is copied through untouched.
 */
function computeSplice(doc, target) {
  const { lines, fmStart, fmEnd } = doc;
  const regions = new Map(); // startIdx -> { end, replacement: string[] }

  const linksLine = emitArray("links", target.links);

  if (doc.linksBlock) {
    const replacement = [];
    // Only the comments the splice actually owns are re-emitted; the ones left
    // in place are outside the region and must not be duplicated here.
    for (const c of doc.linksComments) {
      if (c.moved) replacement.push(`#${c.proposed.replace(/^#/, "")}`);
    }
    replacement.push(linksLine);
    regions.set(doc.linksBlock.leadingStart, { end: doc.linksBlock.end, replacement });
  }
  if (doc.supersededByBlock) {
    regions.set(doc.supersededByBlock.start, { end: doc.supersededByBlock.end, replacement: [] });
  }
  for (const key of MANAGED_TOP_LEVEL_KEYS) {
    const block = doc.managedBlocks[key];
    if (block) regions.set(block.start, { end: block.end, replacement: [] });
  }

  const inserted = [];
  // `links:` is emitted unconditionally. When the document has a block it is
  // emitted in place (above); otherwise it is inserted with the other keys, so
  // the "always emitted" assumption holds for every document without exception.
  if (!doc.linksBlock) inserted.push(linksLine);
  for (const key of EMITTED_TOP_LEVEL_KEYS) {
    if (target[key].length > 0) inserted.push(emitArray(key, target[key]));
  }

  // Anchor: after `status:`. Fall back to just before the links block, then to
  // just before the closing `---` — so "no status: line" degrades to a
  // well-defined insertion point instead of refusing the document.
  const anchorAfter = doc.statusIdx;
  let anchorBefore = -1;
  if (anchorAfter === -1) {
    if (doc.linksBlock) anchorBefore = doc.linksBlock.leadingStart;
    else if (fmEnd > fmStart) anchorBefore = fmEnd;
    else if (inserted.length) return { unsafe: UNSAFE.NO_ANCHOR };
  }
  if (anchorAfter !== -1) {
    for (const [start, region] of regions) {
      if (anchorAfter >= start && anchorAfter < region.end) return { unsafe: UNSAFE.ANCHOR_INSIDE_REMOVAL };
    }
  }

  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === anchorBefore && inserted.length) out.push(...inserted);
    if (i >= fmStart && i < fmEnd) {
      const region = regions.get(i);
      if (region) {
        out.push(...region.replacement);
        i = region.end - 1;
        continue;
      }
      out.push(lines[i]);
      if (i === anchorAfter && inserted.length) out.push(...inserted);
      continue;
    }
    out.push(lines[i]);
  }

  return { newContent: out.join("\n") };
}

/** The frontmatter block text of a raw document, for before/after reporting. */
function frontmatterText(raw) {
  const loc = locateFrontmatter(raw);
  if (!loc.ok) return null;
  return loc.lines.slice(loc.fmStart, loc.fmEnd).join("\n");
}

// ── Filesystem walk + initiative attribution ─────────────────────────────────

async function walk(root) {
  const files = [];
  const initiativeDirs = [];
  async function recurse(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some(e => e.isFile() && e.name === "initiative.json")) initiativeDirs.push(dir);
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await recurse(full);
      else if (entry.isFile() && entry.name.endsWith(".md")) files.push(full);
    }
  }
  await recurse(root);
  files.sort();
  initiativeDirs.sort((a, b) => b.length - a.length); // deepest first
  return { files, initiativeDirs };
}

/** Initiative slug = basename of the nearest ancestor directory holding an
 *  initiative.json. Structural, so it works whether the caller points at a
 *  deployment root or directly at source/initiatives. */
function initiativeFor(filePath, initiativeDirs) {
  for (const dir of initiativeDirs) {
    if (filePath === dir || filePath.startsWith(dir + "/")) return basename(dir);
  }
  return null;
}

// ── Report ───────────────────────────────────────────────────────────────────

function buildReport(model, plans, { corpusRoot, execute }) {
  const report = {
    corpusRoot,
    mode: execute ? "execute" : "dry-run",
    generatedAt: new Date().toISOString(),
    assumptions: [
      "Empty succeeded_by / resolves / refined_by are OMITTED, not emitted as `[]`. `links:` is always emitted, as `links: []` when empty — on every migrated document, including one that never carried a `links:` key.",
      "There are THREE top-level link fields: succeeded_by, resolves, refined_by. `resolved_by` is emitted NOWHERE. Each `A resolved_by T` entry is either PAIRED (T already carries `resolves ∋ A`, so the key is redundant and is DROPPED — logged under resolvedByConsumed) or UNPAIRED (no forward edge exists, or T is not in the corpus so pairing cannot be established). One unpaired entry REFUSES the whole document: it is left byte-identical, counted as unsafe, and reported under needsHumanDecision. D7 forbids auto-inverting, and a promoted top-level `resolved_by:` would parse and validate while contributing zero graph edges.",
      "`refined_by` stays LOSER-SIDE and is not renamed to `refines` (D6) — no target document receives a new field.",
      "`links` and `succeeded_by` are emitted sorted-unique; `resolves` and `refined_by` preserve source order (promoted as-is).",
      "Arrays are emitted as single-line unquoted YAML flow sequences.",
      "Every comment in, attached to, or trailing on a `links:` block is reported — whole-line and inline alike. Comments the splice owns are re-emitted on their own line above the new `links:` key; a column-0 comment sitting between the block and the next key has ambiguous ownership and is left byte-identical where it is.",
    ],
    totals: {
      filesScanned: model.docs.length,
      documentsScanned: model.docs.filter(d => !d.notADocument).length,
      filesSkippedNotADocument: 0,
      filesChanged: 0,
      filesAlreadyMigrated: 0,
      filesUnsafe: 0,
      succeededByEdges: 0,
      flattenedDistinctions: 0,
      resolvedByConsumed: 0,
      resolvedByNeedingHumanDecision: 0,
      documentsRefusedForResolvedBy: 0,
      droppedDependsOn: 0,
      commentsFound: 0,
      commentsRewritten: 0,
      commentsNeedingHuman: 0,
      duplicateIdsRemoved: 0,
      docsWithLinksBodySection: 0,
      linksBodySections: 0,
    },
    changedFiles: [],
    flattenedDistinctions: [],
    liveDocsWithSuccessor: [],
    resolvedByConsumed: [],
    needsHumanDecision: [],
    droppedDependsOn: [],
    linksBlockComments: [],
    dedupes: [],
    unsafeFiles: [],
    skippedNotADocument: [],
    nonUniqueIds: model.nonUniqueIds,
    nonUniqueIdReferences: model.nonUniqueIdReferences,
    duplicateInitiativeIdKeys: model.duplicateKeys,
    foldTargetsOutsideCorpus: model.unresolvedFolds,
    ambiguousFoldTargets: model.ambiguousFolds,
    linksBodySections: [],
    coercions: [],
    alreadyMigrated: [],
  };

  for (const plan of plans) {
    const doc = plan.doc;

    if (plan.status === "not-a-document") {
      report.totals.filesSkippedNotADocument++;
      report.skippedNotADocument.push(doc.relPath);
      continue;
    }

    if (doc.linksBodySections > 0) {
      report.totals.docsWithLinksBodySection++;
      report.totals.linksBodySections += doc.linksBodySections;
      report.linksBodySections.push({ file: doc.relPath, count: doc.linksBodySections });
    }
    for (const c of doc.coercions) report.coercions.push({ file: doc.relPath, ...c });

    for (const c of doc.linksComments) {
      report.totals.commentsFound++;
      if (c.rewritten) report.totals.commentsRewritten++;
      if (c.needsHuman) report.totals.commentsNeedingHuman++;
      report.linksBlockComments.push({
        file: doc.relPath,
        line: c.line,
        position: c.position,
        // `c.moved` records where the splice WOULD put this comment. Nothing actually
        // moves unless the document is rewritten, so a no-op or refused document must
        // report false — this field is read as a statement about what happened.
        movedAboveLinksKey: plan.status === "change" && Boolean(c.moved),
        rule: c.rule,
        stale: c.stale,
        rewritten: c.rewritten,
        needsHumanDecision: c.needsHuman,
        original: c.original,
        proposed: c.proposed,
        note: c.note,
      });
    }

    // resolved_by disposal is reported for refused documents too — a document
    // refused BECAUSE of an unpaired resolved_by is exactly the one whose
    // targets the human needs to see.
    if (plan.target) {
      // Only a document that actually migrates has its paired keys dropped. A
      // refused document keeps every one of them, so claiming they were
      // consumed would be a false entry in the very report that gates the run.
      for (const e of plan.status === "unsafe" ? [] : plan.target.resolvedByConsumed) {
        report.totals.resolvedByConsumed++;
        report.resolvedByConsumed.push({
          file: doc.relPath,
          fromId: doc.id,
          target: e.id,
          targetFile: e.targetFile,
          note:
            `\`${e.id}\` already carries \`resolves ∋ ${doc.id}\`, so the reverse key is redundant: ` +
            "dropped, forward edge untouched on the target. Nothing is lost.",
        });
      }
      for (const e of plan.target.resolvedByUnpaired) {
        report.totals.resolvedByNeedingHumanDecision++;
        report.needsHumanDecision.push({
          file: doc.relPath,
          fromId: doc.id,
          fromDocType: doc.docType,
          fromStatus: doc.status,
          target: e.id,
          targetDocType: e.targetDocType,
          targetStatus: e.targetStatus,
          targetFile: e.targetFile,
          resolution: e.resolution,
          note:
            `\`${doc.id}\` names \`${e.id}\` as its resolver, but \`${e.id}\` carries no matching ` +
            "`resolves`. Dropping the key loses the edge; inverting it invents one (D7). Document " +
            "refused whole and left byte-identical — decide by hand, then re-run.",
        });
      }
      if (plan.target.resolvedByUnpaired.length > 0) report.totals.documentsRefusedForResolvedBy++;
    }

    if (plan.status === "unsafe") {
      report.totals.filesUnsafe++;
      report.unsafeFiles.push({ file: doc.relPath, reasons: plan.reasons });
      continue;
    }

    const target = plan.target;

    for (const d of target.duplicatesRemoved) {
      report.totals.duplicateIdsRemoved++;
      report.dedupes.push({
        file: doc.relPath,
        id: d.id,
        note: `\`${d.id}\` appeared in both \`related\` and \`evidence\` (dropped from \`${d.field}\` on merge)`,
      });
    }
    for (const id of target.dependsOnDropped) {
      report.totals.droppedDependsOn++;
      report.droppedDependsOn.push({
        file: doc.relPath,
        fromId: doc.id,
        droppedTarget: id,
        note: "links.depends_on is dropped per D1 — the edge is not preserved anywhere in the new schema.",
      });
    }

    report.totals.succeededByEdges += target.succeeded_by.length;
    const relations = succeededByRelations(target);
    if (target.succeeded_by.length > 0 && relations.length > 1) {
      report.totals.flattenedDistinctions++;
      report.flattenedDistinctions.push({
        file: doc.relPath,
        id: doc.id,
        status: doc.status,
        succeeded_by: target.succeeded_by,
        relationsFlattened: relations,
        contributions: provenanceRows(target),
        note: "succeeded_by merges two or more distinct RELATIONS — the absorbed-vs-reversed distinction now lives only in the body banner (D4).",
      });
    }
    if (target.succeeded_by.length > 0 && doc.status && !["archived", "superseded", "rejected"].includes(doc.status)) {
      report.liveDocsWithSuccessor.push({
        file: doc.relPath,
        id: doc.id,
        status: doc.status,
        succeeded_by: target.succeeded_by,
        contributions: provenanceRows(target),
        note: "Live status with a non-empty succeeded_by — the intended encoding of a partial supersession (D4). Confirm it reads right.",
      });
    }

    if (plan.status === "no-op") {
      report.totals.filesAlreadyMigrated++;
      report.alreadyMigrated.push(doc.relPath);
      continue;
    }

    report.totals.filesChanged++;
    report.changedFiles.push({
      file: doc.relPath,
      id: doc.id,
      initiative: doc.initiative,
      doc_type: doc.docType,
      status: doc.status,
      before: { frontmatter: frontmatterText(doc.raw) },
      after: { frontmatter: frontmatterText(plan.newContent) },
      beforeFields: {
        // Keyed off the SHAPE, not off `isLegacy` — a flat document carrying a
        // legacy `superseded_by:` scalar is legacy AND flat, and reporting its
        // sub-key map (`{}`) would misreport its own before-value.
        links: doc.linksIsArray ? doc.flatLinks : doc.linksBlock ? doc.sub : null,
        superseded_by: doc.supersededByScalar,
        ...Object.fromEntries(
          MANAGED_TOP_LEVEL_KEYS.filter(k => (doc.existing[k] ?? []).length).map(k => [k, doc.existing[k]]),
        ),
      },
      afterFields: {
        links: target.links,
        ...Object.fromEntries(EMITTED_TOP_LEVEL_KEYS.filter(k => target[k].length).map(k => [k, target[k]])),
      },
      succeededByProvenance: provenanceRows(target),
      linksBodySections: doc.linksBodySections,
    });
  }

  return report;
}

function renderMarkdown(report) {
  const L = [];
  const t = report.totals;
  L.push("# Link schema migration — review report");
  L.push("");
  L.push(`- corpus root: \`${report.corpusRoot}\``);
  L.push(`- mode: **${report.mode}**`);
  L.push(`- generated: ${report.generatedAt}`);
  L.push("");
  L.push("## Totals");
  L.push("");
  L.push("| metric | count |");
  L.push("|---|---:|");
  L.push(`| files walked | ${t.filesScanned} |`);
  L.push(`| …skipped: no frontmatter, not a document | ${t.filesSkippedNotADocument} |`);
  L.push(`| documents scanned | ${t.documentsScanned} |`);
  L.push(`| documents ${report.mode === "execute" ? "changed" : "that would change"} | ${t.filesChanged} |`);
  L.push(`| documents already migrated (no-op) | ${t.filesAlreadyMigrated} |`);
  L.push(`| documents refused as unsafe | ${t.filesUnsafe} |`);
  L.push(`| succeeded_by edges written | ${t.succeededByEdges} |`);
  L.push(`| documents where succeeded_by flattened a distinction | ${t.flattenedDistinctions} |`);
  L.push(`| resolved_by keys dropped as redundant (paired) | ${t.resolvedByConsumed} |`);
  L.push(`| resolved_by entries needing a human decision (unpaired) | ${t.resolvedByNeedingHumanDecision} |`);
  L.push(`| …documents refused because of them | ${t.documentsRefusedForResolvedBy} |`);
  L.push(`| dropped depends_on edges | ${t.droppedDependsOn} |`);
  L.push(`| links-block comments found | ${t.commentsFound} |`);
  L.push(`| …rewritten | ${t.commentsRewritten} |`);
  L.push(`| …needing a human decision | ${t.commentsNeedingHuman} |`);
  L.push(`| duplicate IDs removed on merge | ${t.duplicateIdsRemoved} |`);
  L.push(`| docs carrying a "## Links" body section (NOT removed) | ${t.docsWithLinksBodySection} |`);
  L.push("");

  L.push("## Assumptions this run encodes");
  L.push("");
  for (const a of report.assumptions) L.push(`- ${a}`);
  L.push("");

  const section = (title, rows, render) => {
    L.push(`## ${title}`);
    L.push("");
    if (!rows.length) {
      L.push("_None._");
      L.push("");
      return;
    }
    for (const row of rows) render(row);
    L.push("");
  };

  section("Documents refused as unsafe (no splice planned)", report.unsafeFiles, r => {
    L.push(`- \`${r.file}\``);
    for (const reason of r.reasons) L.push(`  - ${reason}`);
  });

  section("succeeded_by merges that flattened a distinction (D4)", report.flattenedDistinctions, r => {
    L.push(`### \`${r.id}\` — \`${r.file}\` (status: ${r.status})`);
    L.push("");
    L.push(`Relations flattened together: **${r.relationsFlattened.join(" + ")}**`);
    L.push("");
    L.push("| successor | relation | contributing source field(s) |");
    L.push("|---|---|---|");
    for (const c of r.contributions) {
      L.push(
        `| \`${c.successor}\` | ${c.relations.join(", ") || "_unknown_"} | ${c.sourceFields.map(f => `\`${f}\``).join(", ")} |`,
      );
    }
    L.push("");
    L.push(`> ${r.note}`);
    L.push("");
  });

  section("Live documents carrying a successor (D4, second half)", report.liveDocsWithSuccessor, r => {
    L.push(`- \`${r.id}\` (\`${r.file}\`) — status \`${r.status}\`, succeeded_by \`[${r.succeeded_by.join(", ")}]\``);
    for (const c of r.contributions)
      L.push(`  - \`${c.successor}\` via ${c.sourceFields.map(f => `\`${f}\``).join(", ")}`);
  });

  section(
    "resolved_by entries NEEDING A HUMAN DECISION — document refused, left byte-identical (D7)",
    report.needsHumanDecision,
    r => {
      L.push(`### \`${r.fromId}\` resolved_by \`${r.target}\` — \`${r.file}\``);
      L.push("");
      L.push("| | id | doc_type | status |");
      L.push("|---|---|---|---|");
      L.push(`| source | \`${r.fromId}\` | ${r.fromDocType ?? "_unknown_"} | ${r.fromStatus ?? "_unknown_"} |`);
      L.push(
        `| target | \`${r.target}\` | ${r.targetDocType ?? "_not in corpus_"} | ${r.targetStatus ?? "_not in corpus_"} |`,
      );
      L.push("");
      L.push(`Target resolution: \`${r.resolution}\`.`);
      L.push("");
      L.push(`> ${r.note}`);
      L.push("");
    },
  );

  section(
    "resolved_by keys dropped as redundant — the target already carries the forward edge",
    report.resolvedByConsumed,
    r => {
      L.push(
        `- \`${r.fromId}\` resolved_by \`${r.target}\` (\`${r.file}\`) — \`${r.target}\` carries \`resolves ∋ ${r.fromId}\`; key dropped, target untouched`,
      );
    },
  );

  section("Dropped depends_on edges (D1)", report.droppedDependsOn, r => {
    L.push(`- \`${r.fromId}\` → \`${r.droppedTarget}\` (\`${r.file}\`) — **dropped, not preserved anywhere**`);
  });

  section("Comments found in/attached to a links: block", report.linksBlockComments, r => {
    L.push(`### \`${r.file}\`:${r.line} — ${r.position}, rule \`${r.rule}\``);
    L.push("");
    L.push("```diff");
    L.push(`- ${r.original}`);
    L.push(`+ ${r.proposed}${r.rewritten ? "" : "   (unchanged)"}`);
    L.push("```");
    L.push("");
    L.push(`> ${r.note}`);
    if (r.needsHumanDecision) L.push("> **Carried through verbatim — needs a human decision.**");
    L.push("");
  });

  section("Duplicate IDs removed on the related ∪ evidence merge", report.dedupes, r => {
    L.push(`- \`${r.file}\` — ${r.note}`);
  });

  section("Non-unique document IDs across initiatives", report.nonUniqueIds, r => {
    L.push(`- \`${r.id}\` → ${r.keys.map(k => `\`${k}\``).join(", ")}`);
    for (const ref of report.nonUniqueIdReferences.filter(x => x.id === r.id)) {
      L.push(`  - referenced from \`${ref.from}\` → resolved to \`${ref.resolvedKey ?? "UNRESOLVED"}\` (${ref.how})`);
    }
  });

  section("Fold targets outside the corpus (no file to write)", report.foldTargetsOutsideCorpus, r => {
    L.push(`- \`${r.sourceId}\`.\`links.${r.subkey}\` → \`${r.targetId}\` — ${r.reason} (source: \`${r.source}\`)`);
  });

  section("Ambiguous fold targets (bare id, multiple initiatives) — NOT folded", report.ambiguousFoldTargets, r => {
    L.push(`- \`${r.sourceId}\`.\`links.${r.subkey}\` → \`${r.targetId}\` — candidates: ${r.candidates.join(", ")}`);
  });

  section('Documents carrying a "## Links" body section (reported, NOT removed)', report.linksBodySections, r => {
    L.push(`- \`${r.file}\` — ${r.count}`);
  });

  L.push("## Per-document before / after frontmatter");
  L.push("");
  if (!report.changedFiles.length) L.push("_No document changes._");
  for (const f of report.changedFiles) {
    L.push(`### \`${f.file}\``);
    L.push("");
    L.push(`\`${f.id}\` · ${f.doc_type} · ${f.status} · initiative \`${f.initiative}\``);
    L.push("");
    L.push("**Before**");
    L.push("");
    L.push("```yaml");
    L.push(f.before.frontmatter ?? "");
    L.push("```");
    L.push("");
    L.push("**After**");
    L.push("");
    L.push("```yaml");
    L.push(f.after.frontmatter ?? "");
    L.push("```");
    L.push("");
    if (f.succeededByProvenance.length) {
      L.push("succeeded_by provenance:");
      L.push("");
      for (const c of f.succeededByProvenance) {
        L.push(
          `- \`${c.successor}\` ← ${c.sourceFields.map(x => `\`${x}\``).join(", ")}${c.relations.length ? ` — _${c.relations.join(", ")}_` : ""}`,
        );
      }
      L.push("");
    }
  }

  return L.join("\n") + "\n";
}

// ── Main ─────────────────────────────────────────────────────────────────────

export async function run(corpusRootArg, { execute = false, reportPath = null, quiet = false } = {}) {
  const corpusRoot = resolve(corpusRootArg);
  const { files, initiativeDirs } = await walk(corpusRoot);

  // ── PASS 1 — read-only ────────────────────────────────────────────────
  const docs = [];
  for (const abs of files) {
    const raw = await readFile(abs, "utf8");
    const initiative = initiativeFor(abs, initiativeDirs);
    docs.push(analyzeDocument(raw, relative(corpusRoot, abs), initiative));
    docs[docs.length - 1].absPath = abs;
  }

  const model = buildModel(docs);

  const plans = [];
  for (const doc of docs) {
    if (doc.notADocument) {
      plans.push({ doc, status: "not-a-document", reasons: [doc.notADocument] });
      continue;
    }
    if (doc.unsafe.length) {
      plans.push({ doc, status: "unsafe", reasons: doc.unsafe });
      continue;
    }
    const target = computeTarget(doc, model);
    // An unpaired resolved_by refuses the WHOLE document (D7). Partially
    // migrating it would drop the paired keys and strand the unpaired one in a
    // frontmatter shape that no longer has anywhere to put it.
    if (target.resolvedByUnpaired.length > 0) {
      plans.push({
        doc,
        status: "unsafe",
        target,
        reasons: target.resolvedByUnpaired.map(
          e => `${UNSAFE.RESOLVED_BY_UNPAIRED} (\`${e.id}\`, resolution: ${e.resolution})`,
        ),
      });
      continue;
    }
    if (doc.isLegacy && !doc.linksBlock) {
      // Legacy link data with no locatable block can only come from a
      // top-level superseded_by scalar; that is spliceable on its own.
      if (Object.keys(doc.sub).length > 0) {
        plans.push({ doc, status: "unsafe", target, reasons: [UNSAFE.NO_LINKS_BLOCK] });
        continue;
      }
    }
    if (isNoOp(doc, target)) {
      plans.push({ doc, status: "no-op", target });
      continue;
    }
    const splice = computeSplice(doc, target);
    if (splice.unsafe) {
      plans.push({ doc, status: "unsafe", target, reasons: [splice.unsafe] });
      continue;
    }
    if (splice.newContent === doc.raw) {
      plans.push({ doc, status: "no-op", target });
      continue;
    }
    plans.push({ doc, status: "change", target, newContent: splice.newContent });
  }

  // A forward succession key (`supersedes`/`absorbs`) is CONSUMED from the source and
  // re-emitted as `succeeded_by` on the target. If the target was refused it keeps its
  // legacy frontmatter and never gains that key, so migrating the source alone deletes
  // the edge with nothing to show for it. Refuse the source too.
  //
  // This cascades — refusing a source can strand a third document that folds into IT —
  // so it runs as a worklist to a fixed point. It terminates because `refused` only ever
  // grows and is bounded by the document count; there is no cap and none is needed.
  {
    const planByPath = new Map(plans.map(p => [p.doc.absPath, p]));
    const refused = new Set(plans.filter(p => p.status === "unsafe").map(p => p.doc.absPath));
    const queue = [...refused];
    while (queue.length) {
      const refusedPath = queue.shift();
      for (const plan of plans) {
        if (plan.status !== "change" && plan.status !== "no-op") continue;
        for (const subkey of FORWARD_SUCCESSION_SUBKEYS) {
          for (const targetId of plan.doc.sub?.[subkey] ?? []) {
            const r = resolveId(model, plan.doc, targetId);
            if (!r.doc || r.doc.absPath !== refusedPath) continue;
            const victim = planByPath.get(plan.doc.absPath);
            victim.status = "unsafe";
            victim.reasons = [
              ...(victim.reasons ?? []),
              `${UNSAFE.FOLD_TARGET_REFUSED} (\`links.${subkey}: ${targetId}\`)`,
            ];
            if (!refused.has(plan.doc.absPath)) {
              refused.add(plan.doc.absPath);
              queue.push(plan.doc.absPath);
            }
          }
        }
      }
    }
  }

  const report = buildReport(model, plans, { corpusRoot, execute });

  // ── PASS 2 — write, only after every splice is computed ───────────────
  if (execute) {
    for (const plan of plans) {
      if (plan.status !== "change") continue;
      await writeFile(plan.doc.absPath, plan.newContent, "utf8");
    }
  }

  const base = reportPath
    ? resolve(reportPath).replace(/\.(json|md)$/i, "")
    : resolve(corpusRoot, "..", "..", "migrate-link-schema-report");
  await writeFile(`${base}.json`, JSON.stringify(report, null, 2), "utf8");
  await writeFile(`${base}.md`, renderMarkdown(report), "utf8");

  if (!quiet) {
    const t = report.totals;
    console.log(renderMarkdown(report));
    console.log(`Reports written to ${base}.json and ${base}.md`);
    console.log(
      `\n${execute ? "EXECUTED" : "DRY RUN"}: ${t.documentsScanned} documents scanned, ` +
        `${t.filesChanged} ${execute ? "changed" : "would change"}, ` +
        `${t.filesAlreadyMigrated} already migrated, ${t.filesUnsafe} refused as unsafe, ` +
        `${t.droppedDependsOn} depends_on edges dropped, ${t.resolvedByConsumed} redundant resolved_by keys dropped, ` +
        `${t.resolvedByNeedingHumanDecision} resolved_by entries need a human (${t.documentsRefusedForResolvedBy} documents refused), ` +
        `${t.commentsFound} links-block comments (${t.commentsRewritten} rewritten, ${t.commentsNeedingHuman} need a human).`,
    );
    if (!execute) console.log(`\nRe-run with --execute to write changes.`);
  }

  return { report, plans, model, reportBase: base };
}

// ── Self-test ────────────────────────────────────────────────────────────────

function runSelfTest() {
  const cases = [
    {
      name: "block-list unquoted survives the splice",
      raw: "---\ndoc_type: adr\nid: A\nstatus: accepted\nlinks:\n  related:\n    - B\n    - C\n---\n\nbody\n",
      expectLinks: ["B", "C"],
    },
    {
      name: "multi-line flow with a trailing comma",
      raw: '---\ndoc_type: adr\nid: A\nstatus: accepted\nlinks:\n  related:\n    [\n      "B",\n      "C",\n    ]\n---\n\nbody\n',
      expectLinks: ["B", "C"],
    },
    {
      name: "related ∩ evidence dedupe",
      raw: '---\ndoc_type: adr\nid: A\nstatus: accepted\nlinks:\n  related: ["B", "E"]\n  evidence: ["E"]\n---\n\nbody\n',
      expectLinks: ["B", "E"],
    },
    {
      name: "empty links block",
      raw: "---\ndoc_type: adr\nid: A\nstatus: accepted\nlinks:\n  related: []\n  evidence: []\n---\n\nbody\n",
      expectLinks: [],
    },
  ];

  let pass = 0;
  let fail = 0;
  console.log("── migrate-link-schema self-test ──\n");
  for (const c of cases) {
    const doc = analyzeDocument(c.raw, "self-test.md", "x");
    doc.foldContributions = [];
    const target = computeTarget(doc);
    const splice = computeSplice(doc, target);
    const ok =
      !splice.unsafe &&
      arraysEqual(target.links, c.expectLinks) &&
      splice.newContent.includes(emitArray("links", c.expectLinks)) &&
      splice.newContent.endsWith("\nbody\n");
    if (ok) pass++;
    else fail++;
    console.log(`[${ok ? "PASS" : "FAIL"}] ${c.name}`);
    if (!ok) {
      console.log(`  links:  ${JSON.stringify(target.links)} (expected ${JSON.stringify(c.expectLinks)})`);
      console.log(`  output: ${JSON.stringify(splice.newContent)}`);
      if (splice.unsafe) console.log(`  unsafe: ${splice.unsafe}`);
    }
  }
  console.log(`\nSelf-test: ${pass}/${cases.length} passed, ${fail} failed.`);
  return fail === 0;
}

// ── CLI entry ────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--self-test")) {
    process.exit(runSelfTest() ? 0 : 1);
  }

  const execute = args.includes("--execute");
  const quiet = args.includes("--quiet");
  const reportFlag = args.indexOf("--report");
  const reportPath = reportFlag !== -1 ? args[reportFlag + 1] : null;
  if (reportFlag !== -1 && !reportPath) {
    console.error("--report requires a path argument");
    process.exit(1);
  }
  const positional = args.filter((a, i) => !a.startsWith("--") && !(reportFlag !== -1 && i === reportFlag + 1));
  const corpusRootArg = positional[0];

  if (!corpusRootArg) {
    console.error("Usage: node scripts/migrate-link-schema.mjs <corpus-root> [--execute] [--report <path>]");
    console.error("       node scripts/migrate-link-schema.mjs --self-test");
    process.exit(1);
  }

  const { report } = await run(corpusRootArg, { execute, reportPath, quiet });
  process.exit(report.totals.filesUnsafe > 0 ? 2 : 0);
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

export { analyzeDocument, computeTarget, computeSplice, buildModel, classifyComment, resolveId };
