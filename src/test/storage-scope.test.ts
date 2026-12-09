import { describe, expect, it } from "vitest";
import { md5Hex } from "@/lib/md5";
import { normalizeSubpath, storageKeyFor } from "@/lib/storage";

describe("sub-path storage scoping", () => {
  it("hashes the root to the well-known empty-input MD5", () => {
    // Sanity-check the hand-rolled MD5 against a published vector.
    expect(md5Hex("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5Hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(md5Hex("/")).toBe("6666cd76f96956469e7be39d750cc7d9");
  });

  it("stores the same root key regardless of trailing-slash or query spelling", () => {
    const root = storageKeyFor("/", "demo.state");
    expect(storageKeyFor("", "demo.state")).toBe(root);
    expect(storageKeyFor("/?x=1", "demo.state")).toBe(root);
  });

  it("keeps sibling sub-paths apart", () => {
    expect(storageKeyFor("/somepath/a", "demo.state")).not.toBe(
      storageKeyFor("/somepath/b", "demo.state"),
    );
    expect(storageKeyFor("/somepath/a", "demo.state")).not.toBe(storageKeyFor("/", "demo.state"));
    expect(storageKeyFor("/somepath/a", "demo.state")).toBe(
      storageKeyFor("/somepath/a/", "demo.state"),
    );
  });

  it("separates different stored names within one sub-path", () => {
    expect(storageKeyFor("/somepath/a", "demo.state")).not.toBe(
      storageKeyFor("/somepath/a", "demo.userId"),
    );
  });

  it("normalises a bare path the way a served URL would", () => {
    expect(normalizeSubpath("repo/preview-builds/x/")).toBe("/repo/preview-builds/x");
    expect(normalizeSubpath("/")).toBe("/");
  });
});
