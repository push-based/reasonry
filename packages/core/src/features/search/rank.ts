/**
 * Corpus term statistics and the score-shaping helpers the IDF pass uses.
 */

import type { Encoder } from "flexsearch";
import type { DocumentEntry } from "../documents/store.js";
import type { SearchConfig } from "../../kernel/config/schema.js";
import { makeEncoder } from "./builder.js";

/**
 * Corpus term statistics, built alongside the index and discarded with it.
 *
 * `tokens` is the sorted list of every distinct encoded token in the indexed fields, and
 * `postings` maps each to the set of documents carrying it. Together they answer the only
 * question the IDF pass asks: how many documents does a query term actually reach?
 *
 * That has to be a prefix question, not an equality one, because the index tokenizes
 * `forward` — a document term "structured" is reachable by the query term "structure".
 * Sorting the token list makes each prefix a contiguous range, so the reach of a term is
 * a binary search plus a short walk rather than a scan of the corpus.
 */
export interface TermStats {
  tokens: string[];
  postings: Map<string, Set<string>>;
  docCount: number;
}

/**
 * Split a string into encoded tokens using the index's own encoder, so "shares a term"
 * means here exactly what it means inside FlexSearch. Single-character tokens and bare
 * numbers are dropped: both reach most of the corpus and neither discriminates.
 */
export function encodeTerms(encoder: Encoder, text: string): string[] {
  const out: string[] = [];
  for (const raw of String(text ?? "").split(/[^\p{L}\p{N}]+/u)) {
    if (!raw || /^\d+$/.test(raw)) continue;
    for (const token of encoder.encode(raw)) {
      if (token && token.length > 1) out.push(token);
    }
  }
  return out;
}

/** Build the corpus term statistics the IDF pass scores against. */
export function buildTermStats(docs: DocumentEntry[], searchConfig: SearchConfig): TermStats {
  const encoder = makeEncoder(searchConfig);
  const indexedFields = searchConfig.fields.map(f => f.field);
  const postings = new Map<string, Set<string>>();

  for (const doc of docs) {
    const text = indexedFields
      // oxlint-disable-next-line typescript/no-base-to-string -- indexed fields are strings or string arrays
      .map(f => String((doc as unknown as Record<string, unknown>)[f] ?? ""))
      .concat(doc.aliases ?? [])
      .join(" ");
    for (const token of new Set(encodeTerms(encoder, text))) {
      let posting = postings.get(token);
      if (!posting) postings.set(token, (posting = new Set()));
      posting.add(doc.id);
    }
  }

  return { tokens: [...postings.keys()].sort(), postings, docCount: docs.length };
}

/** Index of the first token >= `prefix` in the sorted token list. */
function lowerBound(tokens: string[], prefix: string): number {
  let lo = 0;
  let hi = tokens.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tokens[mid] < prefix) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * How many documents a query term reaches, counting forward-prefix matches. Returns 0 for
 * a term no document carries, which the caller skips rather than scoring.
 */
export function documentReach(stats: TermStats, term: string): number {
  const reached = new Set<string>();
  for (let i = lowerBound(stats.tokens, term); i < stats.tokens.length; i++) {
    const token = stats.tokens[i];
    if (!token.startsWith(term)) break;
    for (const id of stats.postings.get(token)!) reached.add(id);
  }
  return reached.size;
}

/** Scale every score into 0..1 so two passes on different scales can be blended. */
export function normalize(scores: Map<string, number>): Map<string, number> {
  let max = 0;
  for (const value of scores.values()) if (value > max) max = value;
  if (max <= 0) return scores;
  const scaled = new Map<string, number>();
  for (const [id, value] of scores) scaled.set(id, value / max);
  return scaled;
}
