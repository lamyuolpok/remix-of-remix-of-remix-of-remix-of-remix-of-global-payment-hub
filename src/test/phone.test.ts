import { describe, expect, it } from "vitest";
import { toE164 } from "@/lib/phone";

describe("sign-up phone number", () => {
  it("adds the country code to a valid local number", () => {
    expect(toE164("0712 345 678", "KE")).toBe("+254712345678");
  });
  it("rejects a number that is not valid for the country", () => {
    expect(toE164("12345", "KE")).toBeNull();
    expect(toE164("0712345678", "ZZ")).toBeNull();
  });
});
