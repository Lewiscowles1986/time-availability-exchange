import { describe, expect, it } from "vitest";
import { alpha, parseHex, tint } from "@/lib/color";

describe("colour tints", () => {
  it("mixes towards white in proportion to the amount", () => {
    expect(tint("#000000", 0.5)).toBe("#808080");
    expect(tint("#000000", 0.8)).toBe("#cccccc");
    expect(tint("#ffffff", 0.5)).toBe("#ffffff");
  });
  it("is unchanged at 0 and white at 1", () => {
    expect(tint("#2563eb", 0)).toBe("#2563eb");
    expect(tint("#2563eb", 1)).toBe("#ffffff");
  });
  it("expands 3-digit hex and clamps out-of-range amounts", () => {
    expect(tint("#abc", 0.5)).toBe("#d5dde6");
    expect(tint("#2563eb", 2)).toBe("#ffffff");
    expect(tint("#2563eb", -1)).toBe("#2563eb");
  });
  it("returns unparseable input untouched", () => {
    expect(tint("hotpink", 0.5)).toBe("hotpink");
    expect(parseHex("nope")).toBeNull();
  });
  it("builds rgba from a hex colour", () => {
    expect(alpha("#000000", 0.15)).toBe("rgba(0, 0, 0, 0.15)");
    expect(alpha("#ffffff", 1)).toBe("rgba(255, 255, 255, 1)");
  });
});
