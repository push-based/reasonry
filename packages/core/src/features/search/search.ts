/**
 * Search execution — index lifecycle, the two-pass scoring blend, and result shaping.
 *
 * The cached index and its term statistics are module-level: both are derived from the
 * same documents under the same config, so they are built together and discarded
 * together. Every mutation path calls `invalidateIndex` from here.
 */

import { getAllDocuments } from "../documents/store.js";
import type { Engine } from "../../kernel/engine.js";
import type { SearchConfig } from "../../kernel/config/schema.js";
import { buildIndex, makeEncoder, type FlexSearchDocument } from "./builder.js";
import { buildTermStats, documentReach, normalize, type TermStats } from "./rank.js";
import { resolveCurrentId } from "./currency.js";
import type { SearchResult, SearchOptions, FieldResultList } from "./types.js";

export type { SearchResult, SearchOptions } from "./types.js";

// The index and its term statistics live on the engine (one per workspace), keyed by
// this symbol, together with the config object they were built from: a different
// config object means a different index, however fresh the current one is.
const SEARCH_INDEX = Symbol("search.index");
interface IndexState {
  index: FlexSearchDocument | null;
  termStats: TermStats | null;
  builtAt: number;
  config: SearchConfig | null;
}
const indexState = (engine: Engine): IndexState =>
  engine.slot<IndexState>(SEARCH_INDEX, () => ({ index: null, termStats: null, builtAt: 0, config: null }));

export async function search(
  engine: Engine,
  query: string,
  searchConfig: SearchConfig,
  opts?: SearchOptions,
): Promise<SearchResult[]> {
  const docs = await getAllDocuments(engine);

  // Rebuild index if stale (> 30s). The term statistics are derived from the same
  // documents under the same config, so they are built and discarded with it.
  const s = indexState(engine);
  if (!s.index || !s.termStats || s.config !== searchConfig || Date.now() - s.builtAt > 30_000) {
    s.index = buildIndex(docs, searchConfig);
    s.termStats = buildTermStats(docs, searchConfig);
    s.builtAt = Date.now();
    s.config = searchConfig;
  }

  // Status accepts one value or an OR-set; excludeStatus is always a set. Empty arrays
  // mean "no filter". Both are enforced in the pre-limit filter below.
  const statusList = opts?.status == null ? [] : Array.isArray(opts.status) ? opts.status : [opts.status];
  const statusSet = statusList.length ? new Set(statusList) : null;
  const excludeSet = opts?.excludeStatus?.length ? new Set(opts.excludeStatus) : null;

  // Build tag filter for native filtering
  const tag: Record<string, string> = {};
  if (opts?.initiative) tag.initiative = opts.initiative;
  if (opts?.docType) tag.doc_type = opts.docType;
  // Native status narrowing only for a single value — FlexSearch's semantics for a
  // multi-value tag restrict are unverified, and the pre-limit filter is authoritative.
  if (statusSet?.size === 1) tag.status = statusList[0];
  // Native provenance filter (RFC-KI-0008) — applied inside searchAsync, BEFORE the
  // relevance limit and the status penalties, so an "owner-validated only" restrict
  // returns the full matching set rather than a truncated slice.
  if (opts?.provenance) tag.provenance = opts.provenance;

  const limit = Math.max(0, opts?.limit ?? 20);
  const suggest = opts?.suggest ?? searchConfig.suggest;
  const tagFilter = Object.keys(tag).length > 0 ? tag : undefined;

  // Ask FlexSearch for more candidates than the caller wants. Re-ranking can only reorder
  // what it is given, so a pool of exactly `limit` lets a document that ranks just outside
  // every field's top-`limit` become unreachable regardless of how it would score.
  const pool = Math.max(limit, 200);

  // Build a resolution lookup from config for field-weighted scoring
  const fieldResolution: Record<string, number> = {};
  for (const f of searchConfig.fields) {
    fieldResolution[f.field] = f.resolution;
  }
  const maxResolution = Math.max(...Object.values(fieldResolution), 1);

  const matchMap = new Map<string, Record<string, string[]>>();
  const activeIndex = s.index;
  const stats = s.termStats;

  /** Run one query against the index with the caller's filters and candidate pool. */
  const runSearch = async (text: string): Promise<FieldResultList> =>
    (await activeIndex.searchAsync(text, {
      limit: pool,
      suggest,
      tag: tagFilter,
    })) as unknown as FieldResultList;

  /**
   * Flatten FlexSearch's per-field result lists into one score map: each field contributes
   * `fieldWeight / (position + 1)`, summed per document, scaled by `weight`.
   */
  const collect = (fieldResults: FieldResultList, weight: number, term: string, into: Map<string, number>): void => {
    for (const fieldResult of fieldResults) {
      const fieldName = fieldResult.field as string;
      const fieldWeight = (fieldResolution[fieldName] ?? 5) / maxResolution;

      for (let pos = 0; pos < fieldResult.result.length; pos++) {
        const docId = String(fieldResult.result[pos]);
        // Position-based score: first result in a field gets full weight, later results decay
        into.set(docId, (into.get(docId) ?? 0) + weight * (fieldWeight / (pos + 1)));

        // Track which fields matched
        const existingMatch = matchMap.get(docId) ?? {};
        existingMatch[fieldName] = existingMatch[fieldName] ?? [term];
        matchMap.set(docId, existingMatch);
      }
    }
  };

  // Pass 1 — the whole query as one string. This is what carries the index's proximity
  // context: scoring term-by-term alone loses the signal that two terms appeared together.
  const wholeScores = new Map<string, number>();
  collect(await runSearch(query), 1, query, wholeScores);

  // Pass 2 — each term separately, weighted by how rare it is. Without this, a match on a
  // term carried by most of the corpus counts for as much as a match on a rare one, which
  // is what lets a document sharing only common vocabulary outrank the right answer.
  //
  // The blend improves such a document's rank rather than guaranteeing it wins: one that
  // matches ONLY the rare term scores at most (1 - alpha), because the whole-query pass
  // contributes nothing to it. Raising the IDF share past 0.5 trades top-10 recall for
  // top-1 precision — measured, not assumed.
  const alpha = searchConfig.wholeQueryWeight ?? 0.5;
  const idfScores = new Map<string, number>();
  if (alpha < 1) {
    const encoder = makeEncoder(searchConfig);
    // Map each encoded token back to the FIRST query word that produced it, so `match`
    // records the word the caller typed rather than the encoder's internal token; the
    // token is still what we search and score against, so scores are unchanged.
    const tokenWord = new Map<string, string>();
    for (const word of String(query).split(/[^\p{L}\p{N}]+/u)) {
      if (!word || /^\d+$/.test(word)) continue;
      for (const token of encoder.encode(word)) {
        if (token && token.length > 1 && !tokenWord.has(token)) tokenWord.set(token, word);
      }
    }
    for (const [token, word] of tokenWord) {
      const reach = documentReach(stats, token);
      if (reach === 0) continue; // matches nothing; scoring it would only add noise
      const idf = Math.log(1 + stats.docCount / reach);
      collect(await runSearch(token), idf, word, idfScores);
    }
  }

  // Blend the two passes. Both are max-normalized first because their raw magnitudes are
  // not comparable — the IDF pass carries a log factor the whole-query pass does not.
  //
  // The blend is then rescaled back onto the whole-query pass's original magnitude, so
  // `minScore` keeps the meaning it was tuned against and does not silently become a
  // different filter.
  //
  // At alpha = 1 the scoring formula reduces to the pre-IDF score, but results are still
  // not identical to the release before this one: the candidate pool above also widened,
  // which reorders the tail. Setting alpha = 1 disables IDF, not the whole change.
  const scoreMap = new Map<string, number>();
  if (alpha >= 1 || idfScores.size === 0) {
    for (const [id, value] of wholeScores) scoreMap.set(id, value);
  } else {
    const maxWhole = Math.max(0, ...wholeScores.values());
    const maxIdf = Math.max(0, ...idfScores.values());
    const scale = maxWhole > 0 ? maxWhole : maxIdf;
    const normWhole = normalize(wholeScores);
    const normIdf = normalize(idfScores);
    for (const id of new Set([...normWhole.keys(), ...normIdf.keys()])) {
      const blended = alpha * (normWhole.get(id) ?? 0) + (1 - alpha) * (normIdf.get(id) ?? 0);
      scoreMap.set(id, blended * scale);
    }
  }

  // Apply status penalties (archived/superseded/rejected get demoted)
  const statusPenalties = searchConfig.statusPenalties ?? {};
  const docsById = new Map(docs.map(d => [d.id, d]));
  for (const [docId, rawScore] of scoreMap) {
    const doc = docsById.get(docId);
    if (!doc) continue;
    const penalty = statusPenalties[doc.status];
    if (penalty !== undefined) {
      scoreMap.set(docId, rawScore * penalty);
    }
  }

  // Sort by aggregated score (higher = matched in more fields)
  // Apply minimum score threshold to filter noise
  const minScore = searchConfig.minScore ?? 0.15;
  const ranked = [...scoreMap.entries()]
    .filter(([, score]) => score >= minScore)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  // Native FlexSearch tag filtering OR-combines its keys and is silently dropped when a
  // value has no postings (RFC-KI-0008). Re-apply the requested restricts as an AND over
  // the documents' own fields, BEFORE the limit, so combining filters narrows rather than
  // widens, and an unsatisfiable restrict — e.g. owner-validated in a corpus holding none —
  // returns the empty set instead of the whole corpus, unmarked. The `tags` OR-restrict
  // is enforced here too: it has no native field at all, and filtering it after the limit
  // would silently drop matches ranked past the cut.
  const sortedIds = ranked
    .filter(id => {
      const doc = docsById.get(id);
      if (!doc) return false;
      if (opts?.initiative && doc.initiative !== opts.initiative) return false;
      if (opts?.docType && doc.doc_type !== opts.docType) return false;
      if (statusSet && !statusSet.has(doc.status)) return false;
      if (excludeSet && excludeSet.has(doc.status)) return false;
      if (opts?.provenance && !doc.tags.includes(opts.provenance)) return false;
      if (opts?.tags?.length && !doc.tags.some(t => opts.tags!.includes(t))) return false;
      return true;
    })
    .slice(0, limit);

  const results: SearchResult[] = [];
  for (const docId of sortedIds) {
    const doc = docsById.get(docId);
    if (!doc) continue;

    const summary = doc.summary ?? "";
    // Leading \s* tolerates the newline gray-matter leaves at the start of the body,
    // so a leading markdown heading is actually stripped from the excerpt.
    const bodyExcerpt =
      !summary && doc.body
        ? doc.body
            .replace(/^\s*#[^\n]*\n+/, "")
            .slice(0, 150)
            .trim()
        : "";

    const currentId = resolveCurrentId(doc.id, docsById);

    results.push({
      id: doc.id,
      score: scoreMap.get(docId) ?? 0,
      title: doc.title ?? "",
      doc_type: doc.doc_type ?? "",
      status: doc.status ?? "",
      initiative: doc.initiative ?? "",
      tags: doc.tags ?? [],
      summary,
      bodyExcerpt,
      ...(currentId ? { currentId } : {}),
      match: matchMap.get(docId) ?? {},
    });
  }

  return results;
}

export function invalidateIndex(engine: Engine): void {
  const s = indexState(engine);
  s.index = null;
  s.termStats = null;
  s.builtAt = 0;
  s.config = null;
}
