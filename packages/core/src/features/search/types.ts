/**
 * Search surface types — one ranked hit, and the filters a query accepts.
 */

export interface SearchResult {
  id: string;
  score: number;
  title: string;
  doc_type: string;
  status: string;
  initiative: string;
  tags: string[];
  summary: string;
  bodyExcerpt: string;
  /**
   * When this hit is superseded/archived, the id of its current replacement
   * (resolved along the succeeded_by chain). Absent when the hit is current.
   */
  currentId?: string;
  match: Record<string, string[]>;
}

export interface SearchOptions {
  initiative?: string;
  docType?: string;
  /** One status, or an OR-set of statuses. An empty array means no filter. */
  status?: string | string[];
  /** Drop documents whose status is in this set. ANDed with `status`. */
  excludeStatus?: string[];
  /** Native provenance/* tag filter (RFC-KI-0008) — applied before the relevance limit. */
  provenance?: string;
  tags?: string[];
  limit?: number;
  suggest?: boolean;
}

/**
 * The shape `Document.searchAsync` returns for a field-scoped query: one ranked result
 * list per matched field. Declared structurally because the method's overload union is
 * not iterable as a type, and only these two members are ever read.
 */
export type FieldResultList = Array<{ field: string | number; result: Array<string | number> }>;
