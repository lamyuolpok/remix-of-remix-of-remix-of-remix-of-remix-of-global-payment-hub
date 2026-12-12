import { describe, expect, it } from "vitest";
import { SECTIONS, isWebhookUrl, roleAccess } from "@/lib/account";

describe("team roles", () => {
  it("gives an admin every section", () => {
    expect(roleAccess("Admin")).toEqual(SECTIONS.map(([id]) => id));
  });
  it("gives a viewer only overview and transactions", () => {
    expect(roleAccess("Viewer")).toEqual(["overview", "transactions"]);
  });
  it("keeps finance out of developer and settings", () => {
    const a = roleAccess("Finance");
    expect(a).toContain("withdraw");
    expect(a).not.toContain("developer");
    expect(a).not.toContain("settings");
  });
  it("gives an unknown role nothing", () => {
    expect(roleAccess("Owner")).toEqual([]);
  });
});

describe("webhook address", () => {
  it("accepts https addresses only", () => {
    expect(isWebhookUrl("https://example.com/hooks/livra")).toBe(true);
    expect(isWebhookUrl("http://example.com/hooks")).toBe(false);
    expect(isWebhookUrl("example.com")).toBe(false);
    expect(isWebhookUrl("https://localhost")).toBe(false);
  });
});
