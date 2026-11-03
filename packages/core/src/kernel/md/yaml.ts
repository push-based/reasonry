// ── YAML scalar emission ────────────────────────────────────────────────────

/**
 * Serialize a string as a YAML double-quoted scalar.
 *
 * JSON's string escaping is a strict subset of YAML's double-quoted style, so
 * JSON.stringify yields a valid and correctly escaped scalar. Do NOT hand-wrap a
 * value in quotes (`"${value}"`) instead: a `"` or `\` inside the value then
 * terminates or re-escapes the scalar and corrupts the *entire* frontmatter
 * block — and because parseFrontmatter() swallows the parse error and returns
 * null, the document silently reads back as having no frontmatter at all (no id,
 * no doc_type), making it invisible to the graph and index.
 */
export function yamlString(value: string): string {
  return JSON.stringify(value);
}
