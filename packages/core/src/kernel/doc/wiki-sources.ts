/**
 * A wiki page's `sources`, in Open Knowledge Format v0.3: a list of `{ id, resource }`
 * entries, `id` naming the source document and `resource` its path from the page's directory.
 */

export interface WikiSource {
  id: string;
  resource: string;
}

/** The source-document IDs a page cites; entries without a string `id` are skipped. */
export function wikiSourceIds(sources: unknown): string[] {
  if (!Array.isArray(sources)) return [];
  return sources.flatMap(s =>
    s && typeof s === "object" && typeof (s as { id?: unknown }).id === "string" ? [(s as { id: string }).id] : [],
  );
}
