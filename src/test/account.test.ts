import { describe, expect, it } from "vitest";
import { SECTIONS, firstIncompleteStep, isWebhookUrl, roleAccess, verificationStepError } from "@/lib/account";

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

describe("business verification steps", () => {
  const business = { legal_name: "Acme Ltd", business_type: "Limited company", registration_number: "PVT-123", address: "1 High Street", city: "Nairobi" };
  const owner = { owner_name: "Alex Jones", owner_dob: "1990-05-01", id_type: "Passport", id_number: "A1234567" };
  const docs = { doc_registration: "cert.pdf", doc_identity: "id.jpg", doc_address: "bill.jpg" };
  it("walks through business, owner and documents before review", () => {
    expect(firstIncompleteStep({})).toBe(0);
    expect(firstIncompleteStep(business)).toBe(1);
    expect(firstIncompleteStep({ ...business, ...owner })).toBe(2);
    expect(firstIncompleteStep({ ...business, ...owner, ...docs })).toBe(3);
  });
  it("needs all three documents", () => {
    expect(verificationStepError(2, { ...docs, doc_identity: "" })).toContain("Owner's ID or passport");
    expect(verificationStepError(2, docs)).toBe("");
  });
  it("needs an owner aged 18 or more", () => {
    const young = `${new Date().getUTCFullYear() - 10}-01-01`;
    expect(verificationStepError(1, { ...owner, owner_dob: young })).toContain("18");
    expect(verificationStepError(1, owner)).toBe("");
  });
  it("names the first missing answer on an untouched step", () => {
    expect(verificationStepError(0, {})).toBe("Enter the registered business name.");
    expect(verificationStepError(1, {})).toBe("Enter the owner's full name.");
  });
});
