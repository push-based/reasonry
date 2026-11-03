import { describe, it, expect, afterEach, vi } from "vitest";
import { today, toKebab } from "../utils.js";

describe("today()", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns a YYYY-MM-DD formatted string", () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("pads single-digit month and day with leading zeros", () => {
    vi.useFakeTimers();
    // month index 0 = January, day 7 → both padded
    vi.setSystemTime(new Date(2026, 0, 7, 12, 0, 0));
    expect(today()).toBe("2026-01-07");
  });

  it("renders a two-digit month/day without extra padding", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 23, 8, 30, 0)); // month index 10 = November
    expect(today()).toBe("2026-11-23");
  });

  it("maps the December month index (11) to '12'", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 0, 0, 0));
    expect(today()).toBe("2026-12-09");
  });

  it("reflects the local Date parts when not faked", () => {
    const d = new Date();
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(
      2,
      "0",
    )}`;
    // today() and the reconstruction above can only disagree across a midnight
    // tick, which the format assertion elsewhere already guards; equal in practice.
    expect(today()).toBe(expected);
  });
});

describe("toKebab()", () => {
  it("joins space-separated words with hyphens and lowercases them", () => {
    expect(toKebab("Hello World")).toBe("hello-world");
  });

  it("collapses runs of whitespace into a single hyphen", () => {
    expect(toKebab("foo   bar")).toBe("foo-bar");
  });

  it("treats tabs and newlines as whitespace", () => {
    expect(toKebab("foo\tbar\nbaz")).toBe("foo-bar-baz");
  });

  it("does NOT split camelCase boundaries (only lowercases)", () => {
    // The impl has no camelCase splitting; it merely lowercases the string.
    expect(toKebab("camelCase")).toBe("camelcase");
  });

  it("strips punctuation that is not alphanumeric/space/hyphen", () => {
    expect(toKebab("Foo.Bar!Baz")).toBe("foobarbaz");
  });

  it("drops underscores entirely (underscore is not an allowed char)", () => {
    expect(toKebab("foo_bar")).toBe("foobar");
  });

  it("leaves an already-kebab string unchanged", () => {
    expect(toKebab("already-kebab")).toBe("already-kebab");
  });

  it("trims leading and trailing whitespace-derived hyphens", () => {
    expect(toKebab("  spaced out  ")).toBe("spaced-out");
  });

  it("trims and collapses literal leading/trailing hyphens", () => {
    expect(toKebab("--foo--")).toBe("foo");
  });

  it("collapses mixed space-and-hyphen separators into one hyphen", () => {
    expect(toKebab("Foo -- Bar")).toBe("foo-bar");
  });

  it("preserves digits", () => {
    expect(toKebab("Version 2 Point 0")).toBe("version-2-point-0");
  });

  it("strips non-ASCII letters (accented characters are removed)", () => {
    // é is outside [a-z0-9], so it is stripped rather than transliterated.
    expect(toKebab("café")).toBe("caf");
  });

  it("returns an empty string for input with no retainable characters", () => {
    expect(toKebab("!!!")).toBe("");
  });

  it("returns an empty string for the empty string", () => {
    expect(toKebab("")).toBe("");
  });
});
