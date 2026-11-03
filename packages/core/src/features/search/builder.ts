/**
 * FlexSearch index construction and encoder resolution.
 */

import { Document, Charset, Encoder, type DocumentData } from "flexsearch";
import type { DocumentEntry } from "../documents/store.js";
import type { SearchConfig } from "../../kernel/config/schema.js";

// FlexSearch requires DocumentData constraint
export type FlexSearchDocument = Document;

const encoderMap: Record<string, unknown> = {
  Exact: Charset.Exact,
  Default: Charset.Default,
  Normalize: Charset.Normalize,
  LatinBalance: Charset.LatinBalance,
  LatinAdvanced: Charset.LatinAdvanced,
  LatinExtra: Charset.LatinExtra,
  LatinSoundex: Charset.LatinSoundex,
};

/**
 * The configured charset preset, falling back to LatinBalance for an unknown name.
 * The return type is deliberately inferred: `encoderMap` is loosely typed, and the
 * `??` narrowing is what makes the result assignable to FlexSearch's own option types.
 */
export function resolveCharset(searchConfig: SearchConfig) {
  return encoderMap[searchConfig.encoder] ?? Charset.LatinBalance;
}

/**
 * A standalone Encoder matching the index's own configuration, so "shares a term"
 * means outside the index exactly what it means inside it.
 */
export function makeEncoder(searchConfig: SearchConfig): Encoder {
  return new Encoder(resolveCharset(searchConfig));
}

export function buildIndex(docs: DocumentEntry[], searchConfig: SearchConfig): FlexSearchDocument {
  const encoder = resolveCharset(searchConfig);

  const docIndex = new Document<DocumentData>({
    tokenize: "forward",
    encoder: encoder,
    cache: searchConfig.cache,
    context: {
      depth: searchConfig.context.depth,
      resolution: searchConfig.context.resolution,
      bidirectional: searchConfig.context.bidirectional,
    },
    document: {
      id: "id",
      tag: searchConfig.tagFields,
      index: searchConfig.fields.map(f => ({
        field: f.field,
        tokenize: f.tokenize,
        resolution: f.resolution,
      })),
      store: searchConfig.storeFields,
    },
  });

  for (const doc of docs) {
    // Fold aliases (RFC-KI-0007) into the indexed body so they are searchable at body
    // weight, WITHOUT mutating the stored/returned entry — read tools keep the clean
    // body and search snippets never show alias tokens. Cast to DocumentData — shape is
    // compatible.
    const indexed = doc.aliases.length ? { ...doc, body: `${doc.body}\n\n${doc.aliases.join(" ")}` } : doc;
    docIndex.add(indexed as unknown as DocumentData);
  }

  return docIndex;
}
