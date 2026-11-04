/**
 * Step `initiative-prefix`: give every initiative a strict initiative.json with a `prefix`
 * (decisions 9 and 82).
 *
 * Before version 1 a manifest carried `adr_prefix: "ADR-VT"`, could be missing (the
 * charter's `adr_prefix` stood in for it), tolerated unknown keys, and held an `agent`
 * block the engine never read. Now a folder is an initiative only when it holds
 * initiative.json, the manifest is strict, and `prefix: "VT"` is the initiative's part of
 * every numbered ID. The charter's `adr_prefix` line goes: nothing reads it.
 *
 * Questions are keyed by the folder name. For a folder with no prefix anywhere, the answer
 * is the prefix, or "none" to leave the folder outside the initiatives.
 */
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";
// `domain` came later (step initiative-domain); it must survive a rerun of this step.
const KNOWN = ["name", "prefix", "domain", "tags", "recommends", "hooks"];
const PREFIX = /^[A-Z][A-Z0-9]*$/;
/** The `adr_prefix` line of a charter's frontmatter. */
const CHARTER_PREFIX = /^adr_prefix:\s*["']?([^"'\n]*?)["']?\s*$/m;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const infix = (adrPrefix: string) => adrPrefix.replace(/^ADR-?/, "");

/** A manifest that already has the version-1 shape. */
const isCurrent = (m: Json) =>
  PREFIX.test(str(m.prefix)) &&
  Array.isArray(m.tags) &&
  Array.isArray(m.recommends) &&
  Object.keys(m).every(k => KNOWN.includes(k));

export const initiativePrefix: MigrationStep = {
  id: "initiative-prefix",
  title: "Store each initiative's ID prefix in a strict initiative.json",
  run(files, ctx) {
    const sourceRoot = (JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { source?: string } }).roots?.source;
    if (!sourceRoot) return;

    // Folders directly under the source root that hold at least one file.
    const folders = new Set<string>();
    for (const path of files.list(sourceRoot)) {
      const [name, ...rest] = path.slice(sourceRoot.length + 1).split("/");
      if (rest.length && !name.startsWith(".")) folders.add(name);
    }

    for (const slug of [...folders].sort()) {
      const dir = `${sourceRoot}/${slug}`;
      const manifestPath = `${dir}/initiative.json`;
      const charterPath = `${dir}/context/charter.md`;
      const charter = files.read(charterPath);
      const dropCharterPrefix = () => {
        if (charter && CHARTER_PREFIX.test(charter)) {
          files.write(
            charterPath,
            charter.replace(/^adr_prefix:.*\n/m, ""),
            "removed adr_prefix from the frontmatter: the prefix lives in initiative.json",
          );
        }
      };

      const text = files.read(manifestPath);
      let manifest: Json | null = null;
      if (text !== null) {
        try {
          const parsed: unknown = JSON.parse(text);
          if (isObject(parsed)) manifest = parsed;
        } catch {
          /* reported below */
        }
        if (!manifest) {
          ctx.ask(slug, `${manifestPath} is not a JSON object. Repair it by hand or with recover_initiative.`);
          continue;
        }
        if (isCurrent(manifest)) {
          dropCharterPrefix();
          continue;
        }
      }

      const answer = ctx.answer(slug);
      let prefix =
        str(manifest?.prefix) || infix(str(manifest?.adr_prefix)) || infix(charter?.match(CHARTER_PREFIX)?.[1] ?? "");
      if (!prefix && !manifest && answer === "none") continue;
      if (!PREFIX.test(prefix)) {
        if (answer && PREFIX.test(answer)) prefix = answer;
        else {
          ctx.ask(
            slug,
            prefix
              ? `${dir} has the ID prefix "${prefix}", which is not upper-case letters and digits. Answer with one, such as "VT".`
              : `${dir} has no ID prefix in initiative.json or its charter. Answer with one, such as "VT", ` +
                  `or "none" to leave the folder outside the initiatives.`,
          );
          continue;
        }
      }

      const next: Json = {};
      if (str(manifest?.name)) next.name = manifest!.name;
      next.prefix = prefix;
      next.tags = Array.isArray(manifest?.tags) ? manifest.tags : [];
      next.recommends = Array.isArray(manifest?.recommends) ? manifest.recommends : [];
      if (str(manifest?.hooks)) next.hooks = manifest!.hooks;
      const dropped = Object.keys(manifest ?? {}).filter(k => !KNOWN.includes(k) && k !== "adr_prefix");
      const summary = [
        manifest ? `set prefix "${prefix}"` : `created with prefix "${prefix}" (the folder had no initiative.json)`,
        ...(dropped.length ? [`dropped keys the engine did not read: ${dropped.join(", ")}`] : []),
      ].join("; ");
      files.write(manifestPath, `${JSON.stringify(next, null, 2)}\n`, summary);
      dropCharterPrefix();
    }
  },
};
