import { describe, expect, it, vi, afterEach } from "vitest";
import {
  canonicalAmount,
  configurationSchema,
  paymentOptions,
  balanceCurrencies,
  validatePayment,
  bankInput,
  validateBank,
} from "@/lib/pawapay";
import { initiateDeposit, withdrawalRequest, depositStatus } from "@/lib/pawapay.server";
const config = {
  countries: [
    {
      country: "KEN",
      displayName: { en: "Kenya" },
      prefix: "254",
      providers: [
        {
          provider: "MPESA_KEN",
          displayName: "M-Pesa",
          logo: "https://static-content.pawapay.io/provider_logos/mpesa.png",
          currencies: [
            {
              currency: "KES",
              operationTypes: {
                DEPOSIT: {
                  minAmount: "10",
                  maxAmount: "100000",
                  decimalsInAmount: "NONE",
                  status: "OPERATIONAL",
                },
              },
            },
          ],
        },
      ],
    },
  ],
};
const options = paymentOptions(configurationSchema.parse(config), "DEPOSIT");
const input = {
  id: "ca949fb1-a25a-4a33-a732-0f1585103f9e",
  country: "KEN",
  provider: "MPESA_KEN",
  currency: "KES",
  amount: "100",
  phone: "254712345678",
};
const session = { uid: "owner", token: "test-session" };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("pawaPay account rules", () => {
  it("offers only providers enabled for the requested operation", () => {
    expect(options.map((o) => o.provider)).toEqual(["MPESA_KEN"]);
    expect(paymentOptions(configurationSchema.parse(config), "PAYOUT")).toEqual([]);
  });
  it("keeps balance currencies to enabled currencies plus USD, EUR and GBP", () => {
    expect(balanceCurrencies(options)).toEqual(["USD", "EUR", "GBP", "KES"]);
  });
  it("rejects providers not enabled on the account", () => {
    expect(() => validatePayment(undefined, "100", "254712345678")).toThrow("not enabled");
  });
  it("enforces provider amount limits", () => {
    expect(() => validatePayment(options[0], "9", "254712345678")).toThrow(
      "between 10 and 100000 KES",
    );
  });
  it("formats amounts without rounding or trailing fractional zeroes", () => {
    expect(canonicalAmount("100.50")).toBe("100.5");
    expect(canonicalAmount("100.00")).toBe("100");
    expect(canonicalAmount("0.01")).toBe("0.01");
  });
  it("requires whole amounts where the provider does not accept decimals", () => {
    expect(() => validatePayment(options[0], "100.50", "254712345678")).toThrow("whole amounts");
  });
  it("normalises international mobile numbers and rejects the wrong country", () => {
    expect(validatePayment(options[0], "100", "+254 712 345 678")).toBe("254712345678");
    expect(() => validatePayment(options[0], "100", "260712345678")).toThrow("254");
  });
  it("accepts only USD, EUR or GBP for cross-border bank accounts", () => {
    const v = bankInput.parse({
      id: input.id,
      account_type: "cross-border",
      holder: "Alex Jones",
      account: "00123456",
      bank: "Bank",
      swift: "BARCGB22",
      branch: "London",
      branch_address: "1 High Street",
      sort_code: "",
      country: "United Kingdom",
      currency: "USD",
    });
    for (const currency of ["USD", "EUR", "GBP"])
      expect(() => validateBank({ ...v, currency }, options)).not.toThrow();
    expect(() => validateBank({ ...v, currency: "KES" }, options)).toThrow("USD, EUR or GBP");
  });
  it("requires all pawaPay bank fields and permits optional sort code", () => {
    expect(
      bankInput.safeParse({
        id: input.id,
        account_type: "local",
        holder: "A",
        account: "12",
        bank: "B",
        swift: "BAD",
        branch: "",
        branch_address: "",
        sort_code: "",
        country: "KEN",
        currency: "KES",
      }).success,
    ).toBe(false);
  });
});
function setupFetch(fn: (url: string, init?: RequestInit) => Promise<Response>) {
  vi.stubEnv("UDC_PAWAPAY_API_KEY", "test-key");
  vi.stubEnv("LOVABLE_API_KEY", "test-key");
  vi.stubGlobal("fetch", vi.fn(fn));
}
describe("financial safeguards", () => {
  it("does not initiate a charge if Firebase cannot save the reference first", async () => {
    const paths: string[] = [];
    setupFetch(async (url) => {
      paths.push(url);
      return url.includes("active-conf")
        ? Response.json(config)
        : new Response("Denied", { status: 403 });
    });
    await expect(initiateDeposit(session, input)).rejects.toThrow("Firebase");
    expect(paths.some((p) => p.endsWith("/v2/deposits"))).toBe(false);
  });
  it("persists a deposit before initiation and never writes spendable credit", async () => {
    const events: string[] = [];
    setupFetch(async (url, init) => {
      if (url.includes("active-conf")) return Response.json(config);
      if (url.includes("firestore")) {
        events.push(url.includes(":runQuery") ? "read" : "saved");
        return url.includes(":runQuery") ? Response.json([]) : Response.json({});
      }
      events.push("charged");
      return Response.json({ status: "ACCEPTED" });
    });
    const result = await initiateDeposit(session, input);
    expect(events).toEqual(["read", "saved", "charged"]);
    expect(result.status).toBe("ACCEPTED");
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/transactions"))).toBe(
      false,
    );
  });
  it("reuses the same deposit ID when retrying without creating a second request", async () => {
    const values = {
      ...input,
      user_id: "owner",
      status: "pending",
      created_at: "2026-12-12T13:00:00Z",
    };
    setupFetch(async (url, init) => {
      if (url.includes("active-conf")) return Response.json(config);
      if (url.includes("firestore"))
        return Response.json([
          {
            document: {
              fields: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [k, { stringValue: v }]),
              ),
            },
          },
        ]);
      const body = JSON.parse(String(init?.body));
      expect(body.depositId).toBe(input.id);
      return Response.json({ status: "DUPLICATE_IGNORED" });
    });
    expect((await initiateDeposit(session, input)).status).toBe("DUPLICATE_IGNORED");
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(
          ([url, init]) =>
            String(url).includes("firestore") &&
            !String(url).includes(":runQuery") &&
            init?.method === "POST",
        ),
    ).toHaveLength(0);
  });
  it("does not call the payout API when withdrawal providers are not enabled", async () => {
    setupFetch(async () => Response.json(config));
    await expect(withdrawalRequest(session, input)).rejects.toThrow("not enabled");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });
  it("reads the payment status inside FOUND, not the outer response status", async () => {
    setupFetch(async (url) =>
      url.includes("firestore")
        ? Response.json([
            {
              document: {
                fields: Object.fromEntries(
                  Object.entries({ ...input, user_id: "owner" }).map(([k, v]) => [
                    k,
                    { stringValue: v },
                  ]),
                ),
              },
            },
          ])
        : Response.json({
            status: "FOUND",
            data: {
              depositId: input.id,
              metadata: { livraUserId: "owner" },
              status: "COMPLETED",
              amount: "100",
              currency: "KES",
              payer: { accountDetails: { phoneNumber: input.phone, provider: input.provider } },
            },
          }),
    );
    expect((await depositStatus(session, input.id)).status).toBe("COMPLETED");
  });
  it("rejects a provider status whose amount does not match the saved request", async () => {
    setupFetch(async (url) =>
      url.includes("firestore")
        ? Response.json([
            {
              document: {
                fields: Object.fromEntries(
                  Object.entries({ ...input, user_id: "owner" }).map(([k, v]) => [
                    k,
                    { stringValue: v },
                  ]),
                ),
              },
            },
          ])
        : Response.json({
            status: "FOUND",
            data: {
              depositId: input.id,
              metadata: { livraUserId: "owner" },
              status: "COMPLETED",
              amount: "1",
              currency: "KES",
              payer: { accountDetails: { phoneNumber: input.phone, provider: input.provider } },
            },
          }),
    );
    await expect(depositStatus(session, input.id)).rejects.toThrow("does not match");
  });
  it("rejects status checks for another user's deposit", async () => {
    setupFetch(async () =>
      Response.json([{ document: { fields: { user_id: { stringValue: "other" } } } }]),
    );
    await expect(depositStatus(session, input.id)).rejects.toThrow("not found");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });
});
