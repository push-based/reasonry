import { describe, it, expect } from "vitest";
import {
  assertHookModuleShape,
  frozenClone,
  hooksFor,
  runFormatHook,
  runParseHook,
  runValidateHook,
  sortKeysDeep,
  z,
  type HookContext,
  type HookRegistry,
} from "../contract.js";

const ctx: HookContext = {
  docType: "evidence",
  id: "EVID-X-0001",
  path: "source/initiatives/x/evidence/e.md",
  initiative: "x",
  workspaceRoot: "/ws",
  attachments: Object.freeze({}),
};

describe("runValidateHook", () => {
  it("routes function issues by severity with the layer prefix and field", () => {
    const r = runValidateHook(
      () => [
        { severity: "error", message: "parcel is required", field: "parcel" },
        { severity: "warning", message: "consider a year" },
      ],
      { doc_type: "evidence" },
      ctx,
    );
    expect(r.errors).toEqual(["hook validate (evidence): parcel: parcel is required"]);
    expect(r.warnings).toEqual(["hook validate (evidence): consider a year"]);
  });

  it("runs a Zod schema through safeParse and maps issue paths to fields", () => {
    const schema = z.object({ parcel: z.string(), year: z.number().int().min(1800) }).loose();
    const r = runValidateHook(schema, { doc_type: "evidence", parcel: 12, year: 1500 }, ctx);
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0]).toMatch(/^hook validate \(evidence\): parcel: /);
    expect(r.errors[1]).toMatch(/^hook validate \(evidence\): year: /);
    expect(runValidateHook(schema, { doc_type: "evidence", parcel: "p", year: 1900 }, ctx)).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it("turns a throw, a non-array return, or a malformed issue into one error each", () => {
    expect(
      runValidateHook(
        () => {
          throw new TypeError("boom");
        },
        {},
        ctx,
      ).errors,
    ).toEqual(["hook validate (evidence) threw: TypeError: boom"]);
    expect(runValidateHook((() => "nope") as never, {}, ctx).errors).toEqual([
      "hook validate (evidence): returned string instead of an array of issues",
    ]);
    expect(runValidateHook((() => [{ bogus: true }]) as never, {}, ctx).errors[0]).toMatch(
      /returned a malformed issue/,
    );
    expect(runValidateHook(() => undefined, {}, ctx)).toEqual({ errors: [], warnings: [] });
  });

  it("hands the hook a frozen clone, so a mutation never reaches the engine", () => {
    const fm = { doc_type: "evidence", links: ["DEC-X-0001"], nested: { when: new Date("2026-01-01") } };
    const r = runValidateHook(
      seen => {
        expect(Object.isFrozen(seen)).toBe(true);
        expect(Object.isFrozen(seen.links)).toBe(true);
        expect((seen as { nested: { when: Date } }).nested.when).toBeInstanceOf(Date);
        expect(() => {
          (seen.links as string[]).push("X");
        }).toThrow();
        return [];
      },
      fm,
      ctx,
    );
    expect(r.errors).toEqual([]);
    expect(fm.links).toEqual(["DEC-X-0001"]);
  });
});

describe("runParseHook", () => {
  it("returns a key-sorted, JSON round-tripped plain object", () => {
    const out = runParseHook(() => ({ z: 1, a: { d: undefined, c: [3, { y: 1, x: 2 }] } }), "body", {}, ctx);
    expect(JSON.stringify(out)).toBe('{"a":{"c":[3,{"x":2,"y":1}]},"z":1}');
  });

  it("names the hook on a throw, a non-object, or an unserializable value", () => {
    expect(() =>
      runParseHook(
        () => {
          throw new Error("bad body");
        },
        "",
        {},
        ctx,
      ),
    ).toThrow("hook parse (evidence) threw: Error: bad body");
    expect(() => runParseHook((() => [1]) as never, "", {}, ctx)).toThrow(
      "returned an array instead of a plain object",
    );
    expect(() => runParseHook((() => "s") as never, "", {}, ctx)).toThrow("returned string instead of a plain object");
    expect(() => runParseHook(() => ({ n: 1n }), "", {}, ctx)).toThrow("not JSON-serializable");
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => runParseHook(() => cyclic, "", {}, ctx)).toThrow("not JSON-serializable");
  });
});

describe("module shape and helpers", () => {
  it("accepts functions and safeParse objects, rejects everything else with the key named", () => {
    const mod = assertHookModuleShape({ evidence: { validate: z.object({}), parse: () => ({}) }, decision: {} });
    expect(Object.keys(mod)).toEqual(["evidence", "decision"]);
    expect(() => assertHookModuleShape(42)).toThrow("default export must be an object keyed by doc_type, got number");
    expect(() => assertHookModuleShape([])).toThrow("got an array");
    expect(() => assertHookModuleShape({ decision: 1 })).toThrow('entry "decision" must be an object');
    expect(() => assertHookModuleShape({ decision: { validate: "x" } })).toThrow(
      'entry "decision".validate must be a function or an object with safeParse',
    );
    expect(() => assertHookModuleShape({ decision: { parse: {} } })).toThrow(
      'entry "decision".parse must be a function',
    );
    expect(() => assertHookModuleShape({ decision: { format: "x" } })).toThrow(
      'entry "decision".format must be a function',
    );
    expect(Object.keys(assertHookModuleShape({ decision: { format: () => "" } }).decision)).toEqual(["format"]);
  });

  it("runFormatHook returns the rendered string and names the hook on a throw or a non-string", () => {
    const ctx: HookContext = {
      docType: "decision",
      id: "DEC-X-0001",
      path: "p",
      initiative: "x",
      workspaceRoot: "/w",
      attachments: Object.freeze({}),
    };
    expect(runFormatHook(data => `## R\n\n${(data as { n: number }).n}`, { n: 1 }, {}, ctx)).toBe("## R\n\n1");
    expect(() =>
      runFormatHook(
        () => {
          throw new Error("boom");
        },
        {},
        {},
        ctx,
      ),
    ).toThrow("hook format (decision) threw: Error: boom");
    expect(() => runFormatHook((() => 42) as never, {}, {}, ctx)).toThrow(
      "hook format (decision): returned number instead of a string",
    );
    // Input is frozen: a hook cannot change the data it renders.
    expect(() =>
      runFormatHook(
        data => {
          (data as { n: number }).n = 2;
          return "";
        },
        { n: 1 },
        {},
        ctx,
      ),
    ).toThrow(/threw: TypeError/);
  });

  it("hooksFor only answers for a loaded entry and string keys", () => {
    const registry: HookRegistry = new Map([
      [
        "x",
        {
          slug: "x",
          modulePath: "/m",
          state: "loaded",
          diagnostics: [],
          warnings: [],
          hooks: { decision: { parse: () => ({}) } },
        },
      ],
      [
        "b",
        { slug: "b", modulePath: null, state: "broken", diagnostics: ["nope"], warnings: [], hooks: { decision: {} } },
      ],
    ]);
    expect(hooksFor(registry, "x", "decision")).not.toBeNull();
    expect(hooksFor(registry, "x", "question")).toBeNull();
    expect(hooksFor(registry, "b", "decision")).toBeNull();
    expect(hooksFor(registry, undefined, "decision")).toBeNull();
    expect(hooksFor(undefined, "x", "decision")).toBeNull();
  });

  it("sortKeysDeep and frozenClone", () => {
    expect(JSON.stringify(sortKeysDeep({ b: [{ d: 1, c: 2 }], a: 0 }))).toBe('{"a":0,"b":[{"c":2,"d":1}]}');
    const c = frozenClone({ a: { b: [1] } });
    expect(Object.isFrozen(c.a.b)).toBe(true);
  });
});
