import { describe, expect, it } from "vitest";
import { DEMO_CREDENTIALS, hasPasskey, seedState, verifyPasskey, verifyPassword } from "@/mocks/db";

const { users } = seedState();
const admin = users.find((u) => u.role === "admin")!;
const passwordOf = (id: string) => DEMO_CREDENTIALS.find((c) => c.userId === id)!.password;

describe("demo sign-in", () => {
  it("accepts an email and the demo password", () => {
    const result = verifyPassword(users, admin.email, passwordOf(admin.id));
    expect("user" in result && result.user.id).toBe(admin.id);
  });

  it("accepts a user id too, and ignores surrounding whitespace/case", () => {
    const result = verifyPassword(users, `  ${admin.email.toUpperCase()} `, passwordOf(admin.id));
    expect("user" in result && result.user.id).toBe(admin.id);
  });

  it("refuses a wrong password or an unknown account with the same message", () => {
    const wrong = verifyPassword(users, admin.email, "not-the-password");
    const unknown = verifyPassword(users, "nobody@example.com", "anything");
    expect("error" in wrong && wrong.error).toBe(
      "That username and password don't match a demo account",
    );
    expect("error" in unknown && unknown.error).toBe(
      "That username and password don't match a demo account",
    );
  });

  it("offers a passkey to the admin, and only to accounts that register one", () => {
    expect(hasPasskey(admin.id)).toBe(true);
    const passkeyUser = users.find((u) => hasPasskey(u.id))!;
    const result = verifyPasskey(users, passkeyUser.id);
    expect("user" in result && result.user.id).toBe(passkeyUser.id);
  });

  it("refuses a passkey for an account without one", () => {
    const noPasskey = users.find((u) => !hasPasskey(u.id))!;
    expect("error" in verifyPasskey(users, noPasskey.id)).toBe(true);
  });
});
