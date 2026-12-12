import { firebaseConfig } from "./firebase-config";
import {
  canonicalAmount,
  configurationSchema,
  paymentOptions,
  validatePayment,
  validateBank,
  validateBankWithdrawal,
  type bankWithdrawalInput,
  type bankInput,
  type paymentInput,
} from "./pawapay";
import type { z } from "zod";

export async function verifyFirebase(token: string | undefined) {
  if (!token?.startsWith("Bearer ")) throw new Error("Sign in required.");
  const idToken = token.slice(7);
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!res.ok) throw new Error("Your session expired. Sign in again.");
  const data = (await res.json()) as { users?: { localId: string; disabled?: boolean }[] };
  const user = data.users?.[0];
  if (!user || user.disabled) throw new Error("Sign in required.");
  return { uid: user.localId, token: idToken };
}
export async function providerCall(path: string, body?: unknown): Promise<Record<string, unknown>> {
  const key = process.env["UDC_PAWAPAY_API_KEY"],
    gateway = process.env["LOVABLE_API_KEY"];
  if (!key || !gateway) throw new Error("pawaPay is not connected yet.");
  let response: Response;
  try {
    response = await fetch(`https://connector-gateway.lovable.dev/udc_pawapay${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${gateway}`,
        "X-Connection-Api-Key": key,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new Error("pawaPay did not respond. Use Check status before trying again.");
  }
  if (!response.ok) {
    const detail = await response.text();
    console.error("pawaPay request failed", response.status, detail);
    throw new Error(
      `pawaPay could not process this request (${response.status}). Check your account configuration.`,
    );
  }
  return (await response.json()) as Record<string, unknown>;
}
export async function catalogue() {
  const config = configurationSchema.parse(await providerCall("/v2/active-conf"));
  return {
    deposits: paymentOptions(config, "DEPOSIT"),
    payouts: paymentOptions(config, "PAYOUT"),
    signedRequestsOnly: config.signatureConfiguration?.signedRequestsOnly === true,
  };
}
type Session = Awaited<ReturnType<typeof verifyFirebase>>;
const root = () =>
  `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;
type Value = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
};
async function readRecord(session: Session, table: string, id: string, field = "id") {
  if (table.endsWith("_requests")) {
    // An owner-scoped query can safely return no rows without granting access to
    // another user's document or requiring a special missing-document permission.
    const res = await fetch(`${root()}:runQuery`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: table }],
          where: {
            compositeFilter: {
              op: "AND",
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: "user_id" },
                    op: "EQUAL",
                    value: { stringValue: session.uid },
                  },
                },
                {
                  fieldFilter: {
                    field: { fieldPath: field },
                    op: "EQUAL",
                    value: { stringValue: id },
                  },
                },
              ],
            },
          },
          limit: 1,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.error("Firebase request query failed", res.status);
      throw new Error("Firebase could not read this request. Check the published Firestore rules.");
    }
    const rows = (await res.json()) as { document?: { fields: Record<string, Value> } }[];
    const fields = rows[0]?.document?.fields;
    return fields
      ? (Object.fromEntries(
          Object.entries(fields).map(([k, v]) => [
            k,
            v.stringValue ?? v.doubleValue ?? v.integerValue ?? v.booleanValue,
          ]),
        ) as Record<string, unknown>)
      : null;
  }
  const res = await fetch(`${root()}/${table}/${id}`, {
    headers: { Authorization: `Bearer ${session.token}` },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    console.error("Firebase request read failed", res.status, await res.text());
    throw new Error("Firebase could not read this request. Check the published Firestore rules.");
  }
  const x = (await res.json()) as { fields: Record<string, Value> };
  return Object.fromEntries(
    Object.entries(x.fields).map(([k, v]) => [
      k,
      v.stringValue ?? v.doubleValue ?? v.integerValue ?? v.booleanValue,
    ]),
  ) as Record<string, unknown>;
}
async function saveRequest(session: Session, table: string, v: Record<string, string>) {
  const existing = await readRecord(session, table, v["id"] ?? "");
  if (existing) {
    if (
      existing["user_id"] !== session.uid ||
      Object.entries(v).some(([k, val]) => k !== "created_at" && existing[k] !== val)
    )
      throw new Error("This reference belongs to a different request. Start a new request.");
    return;
  }
  const fields = Object.fromEntries(
    Object.entries(v).map(([k, value]) => [k, { stringValue: value }]),
  );
  const res = await fetch(`${root()}/${table}?documentId=${v["id"]}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 409) {
    const stored = await readRecord(session, table, v["id"] ?? "");
    if (
      stored &&
      Object.entries(v).every(([k, value]) => k === "created_at" || stored[k] === value)
    )
      return;
  }
  if (!res.ok)
    throw new Error(
      "Request was not saved. Publish the updated Firestore rules first. No payment was initiated.",
    );
}
export async function initiateDeposit(session: Session, v: z.infer<typeof paymentInput>) {
  const config = await catalogue();
  if (config.signedRequestsOnly)
    throw new Error(
      "Your pawaPay account requires signed requests. Signing must be configured before collecting deposits.",
    );
  const option = config.deposits.find(
    (o) => o.country === v.country && o.provider === v.provider && o.currency === v.currency,
  );
  const phone = validatePayment(option, v.amount, v.phone);
  const amount = canonicalAmount(v.amount);
  if (option?.authType === "REDIRECT_AUTH")
    throw new Error(
      "This provider requires a hosted authorisation flow that is not enabled yet. Choose another network.",
    );
  if (option?.authType === "PREAUTH" && !v.preAuthorisationCode)
    throw new Error("Enter the provider's pre-authorisation code.");
  await saveRequest(session, "deposit_requests", {
    id: v.id,
    user_id: session.uid,
    country: v.country,
    provider: v.provider,
    currency: v.currency,
    amount,
    phone,
    status: "pending",
    created_at: new Date().toISOString(),
  });
  const x = await providerCall("/v2/deposits", {
    depositId: v.id,
    payer: { type: "MMO", accountDetails: { phoneNumber: phone, provider: v.provider } },
    amount,
    currency: v.currency,
    clientReferenceId: v.id,
    customerMessage: "Livra Payment",
    metadata: [{ livraUserId: session.uid }],
    ...(v.preAuthorisationCode ? { preAuthorisationCode: v.preAuthorisationCode } : {}),
  });
  const reason = x["failureReason"] as { failureCode?: string } | undefined;
  const redirect = x["authorizationUrl"];
  return {
    id: v.id,
    status: String(x["status"] ?? "UNKNOWN"),
    failureCode: reason?.failureCode ?? "",
    redirectUrl: typeof redirect === "string" && redirect.startsWith("https://") ? redirect : "",
  };
}
export async function depositStatus(session: Session, id: string) {
  const request = await readRecord(session, "deposit_requests", id);
  if (!request || request["user_id"] !== session.uid) throw new Error("Request not found.");
  const response = await providerCall(`/v2/deposits/${id}`);
  const data = response["data"] as Record<string, unknown> | undefined;
  if (response["status"] === "NOT_FOUND") return { id, status: "NOT_FOUND", failureCode: "" };
  const value = data ?? response;
  const payer = value["payer"] as
    { accountDetails?: { phoneNumber?: string; provider?: string } } | undefined;
  const metadata = value["metadata"] as { livraUserId?: string } | undefined;
  const valid =
    value["depositId"] === id &&
    metadata?.livraUserId === session.uid &&
    canonicalAmount(String(value["amount"])) === canonicalAmount(String(request["amount"])) &&
    value["currency"] === request["currency"] &&
    payer?.accountDetails?.phoneNumber === request["phone"] &&
    payer?.accountDetails?.provider === request["provider"];
  if (!valid)
    throw new Error(
      "The provider payment does not match this request. Admin reconciliation is required.",
    );
  const failure = value["failureReason"] as { failureCode?: string } | undefined;
  const authUrl = value["authorizationUrl"];
  return {
    id,
    status: String(value["status"] ?? "UNKNOWN"),
    failureCode: failure?.failureCode ?? "",
    authorizationUrl: typeof authUrl === "string" && authUrl.startsWith("https://") ? authUrl : "",
  };
}
export async function withdrawalRequest(session: Session, v: z.infer<typeof paymentInput>) {
  const config = await catalogue();
  const o = config.payouts.find(
    (o) => o.country === v.country && o.provider === v.provider && o.currency === v.currency,
  );
  const phone = validatePayment(o, v.amount, v.phone);
  const profile = await readRecord(session, "profiles", session.uid);
  if (profile?.["verification_status"] !== "verified")
    throw new Error("Verify your business before submitting a withdrawal.");
  await saveRequest(session, "withdrawal_requests", {
    id: v.id,
    user_id: session.uid,
    country: v.country,
    provider: v.provider,
    currency: v.currency,
    amount: v.amount,
    phone,
    status: "pending",
    created_at: new Date().toISOString(),
  });
  return { id: v.id, status: "pending" };
}
export async function bankRequest(session: Session, v: z.infer<typeof bankInput>) {
  const config = await catalogue();
  const crossBorder =
    v.account_type === "cross-border"
      ? await readRecord(session, "settlement_requests", "cross-border", "account_type")
      : null;
  validateBank(v, config.deposits, !!crossBorder && crossBorder["id"] !== v.id);
  await saveRequest(session, "settlement_requests", {
    ...v,
    user_id: session.uid,
    status: "pending",
    created_at: new Date().toISOString(),
  });
  return { id: v.id, status: "pending" };
}
/** Saves a request to pay out to the business's own saved bank account; an admin sends the money. */
export async function bankWithdrawalRequest(
  session: Session,
  v: z.infer<typeof bankWithdrawalInput>,
) {
  const profile = await readRecord(session, "profiles", session.uid);
  if (profile?.["verification_status"] !== "verified")
    throw new Error("Verify your business before submitting a withdrawal.");
  const account = await readRecord(session, "settlement_requests", v.settlement_id);
  const amount = validateBankWithdrawal(account, v.amount);
  await saveRequest(session, "withdrawal_requests", {
    id: v.id,
    user_id: session.uid,
    method: "bank",
    settlement_id: v.settlement_id,
    bank: String(account?.["bank"] ?? ""),
    account: String(account?.["account"] ?? ""),
    country: String(account?.["country"] ?? ""),
    currency: String(account?.["currency"] ?? ""),
    amount,
    status: "pending",
    created_at: new Date().toISOString(),
  });
  return { id: v.id, status: "pending" };
}
