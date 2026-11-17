import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { loadHookRegistry, loadWorkspaceHooks } from "../hooks-loader.js";
import { NOT_A_WORK_TREE_WARNING } from "../git.js";

const DOC_TYPES = ["decision", "question", "evidence", "charter", "context", "plan", "report"];
let ws: TempWorkspace;
let n = 0;
const uniq = () => `hooks-${Date.now()}-${n++}.mjs`;

beforeEach(() => {
  ws = new TempWorkspace();
});
afterEach(() => ws.cleanup());

function load(_slugs = ["alpha"], committable?: (p: string) => boolean) {
  return loadHookRegistry(ws.engine, { committable });
}

describe("loadHookRegistry", () => {
  it("has no entry for an initiative that declares no hooks", async () => {
    ws.addInitiative("alpha");
    expect((await load()).size).toBe(0);
  });

  it("loads a module and exposes its doc_type entries", async () => {
    const file = uniq();
    const dir = ws.addInitiative("alpha", { hooks: file });
    ws.writeRaw(
      join(dir, file),
      `export default { evidence: { validate: () => [{ severity: "error", message: "m" }], parse: () => ({ a: 1 }) } };`,
    );
    const reg = await load();
    const entry = reg.get("alpha")!;
    expect(entry.state).toBe("loaded");
    expect(entry.modulePath).toBe(join(dir, file));
    expect(Object.keys(entry.hooks)).toEqual(["evidence"]);
    expect(typeof entry.hooks.evidence.validate).toBe("function");
    expect(entry.warnings).toEqual([]);
  });

  it("re-imports an edited module (content hash in the URL)", async () => {
    const file = uniq();
    const dir = ws.addInitiative("alpha", { hooks: file });
    ws.writeRaw(join(dir, file), `export default { decision: { parse: () => ({ v: 1 }) } };`);
    const first = (await load()).get("alpha")!.hooks.decision.parse!("", {}, {} as never);
    ws.writeRaw(join(dir, file), `export default { decision: { parse: () => ({ v: 2 }) } };`);
    const second = (await load()).get("alpha")!.hooks.decision.parse!("", {}, {} as never);
    expect([first, second]).toEqual([{ v: 1 }, { v: 2 }]);
  });

  it("marks each failure mode broken with a diagnostic on the manifest", async () => {
    const dir = ws.addInitiative("alpha", { hooks: "missing.mjs" });
    expect((await load()).get("alpha")!.diagnostics[0]).toMatch(/^hooks module not found: "missing.mjs"/);

    writeFileSync(
      join(dir, "initiative.json"),
      JSON.stringify({ prefix: "PROJ", domain: "d", tags: [], recommends: [], hooks: "../escape.mjs" }),
    );
    ws.reset();
    expect((await load()).get("alpha")!.diagnostics).toEqual([
      'hooks path "../escape.mjs" escapes the initiative directory',
    ]);

    mkdirSync(join(dir, "hooksdir"));
    writeFileSync(
      join(dir, "initiative.json"),
      JSON.stringify({ prefix: "PROJ", domain: "d", tags: [], recommends: [], hooks: "hooksdir" }),
    );
    ws.reset();
    expect((await load()).get("alpha")!.diagnostics).toEqual(['hooks path "hooksdir" must be a file, not a directory']);

    const broken = uniq();
    ws.writeRaw(join(dir, broken), "export default { decision: { validate: (");
    writeFileSync(
      join(dir, "initiative.json"),
      JSON.stringify({ prefix: "PROJ", domain: "d", tags: [], recommends: [], hooks: broken }),
    );
    ws.reset();
    // Under vitest the module goes through Vite's parser first, so the error text is
    // Vite's; under plain Node it is a SyntaxError. Both carry the same prefix.
    expect((await load()).get("alpha")!.diagnostics[0]).toMatch(
      new RegExp(`^hooks module "${broken}" failed to import: `),
    );

    const shape = uniq();
    ws.writeRaw(join(dir, shape), "export default 42;");
    writeFileSync(
      join(dir, "initiative.json"),
      JSON.stringify({ prefix: "PROJ", domain: "d", tags: [], recommends: [], hooks: shape }),
    );
    ws.reset();
    expect((await load()).get("alpha")!.diagnostics).toEqual([
      `hooks module "${shape}": default export must be an object keyed by doc_type, got number`,
    ]);
  });

  it("treats a declared module on an invalid manifest as broken, not silently absent", async () => {
    const dir = ws.addInitiative("alpha");
    writeFileSync(
      join(dir, "initiative.json"),
      JSON.stringify({ prefix: "PROJ", tags: "not-an-array", hooks: "h.mjs" }),
    );
    ws.reset();
    const entry = (await load()).get("alpha")!;
    expect(entry.state).toBe("broken");
    expect(entry.diagnostics).toEqual([
      "initiative.json is invalid, so its hooks were not loaded — fix the manifest first",
    ]);
    // The same invalid manifest without a hooks key is nobody's business here.
    writeFileSync(join(dir, "initiative.json"), JSON.stringify({ prefix: "PROJ", tags: "not-an-array" }));
    ws.reset();
    expect((await load()).size).toBe(0);
  });

  it("warns on an entry for a document type the workspace does not configure", async () => {
    const file = uniq();
    const dir = ws.addInitiative("alpha", { hooks: file });
    ws.writeRaw(join(dir, file), `export default { evidence: {}, parcel: { parse: () => ({}) } };`);
    const entry = (await load()).get("alpha")!;
    expect(entry.state).toBe("loaded");
    expect(entry.warnings).toEqual([
      `hooks module "${file}": entry "parcel" is not a configured document type (known: ${DOC_TYPES.join(", ")})`,
    ]);
  });

  it("holds the module itself to the committable rule", async () => {
    const file = uniq();
    const dir = ws.addInitiative("alpha", { hooks: file });
    ws.writeRaw(join(dir, file), `export default {};`);
    const entry = (await load(["alpha"], () => false)).get("alpha")!;
    expect(entry.state).toBe("broken");
    expect(entry.diagnostics).toEqual([`hooks module "${file}" is not a file git would commit (ignored or excluded)`]);
  });
});

describe("loadWorkspaceHooks", () => {
  it("is quiet for a workspace without hooks and warns outside a work tree only when hooks exist", async () => {
    ws.addInitiative("alpha");
    expect((await loadWorkspaceHooks(ws.engine)).warnings).toEqual([]);
    const file = uniq();
    const dir = ws.addInitiative("beta", { hooks: file });
    ws.writeRaw(join(dir, file), "export default {};");
    const { registry, committable, warnings } = await loadWorkspaceHooks(ws.engine);
    expect(registry.get("beta")!.state).toBe("loaded");
    expect(committable).toBeUndefined();
    expect(warnings).toEqual([NOT_A_WORK_TREE_WARNING]);
  });
});
