// @vitest-environment node
import { beforeAll, afterAll, beforeEach, describe, it } from "vitest";
import { readFile } from "node:fs/promises";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc } from "firebase/firestore";
const suite = process.env["FIRESTORE_EMULATOR_HOST"] ? describe : describe.skip;
suite("Firebase payment security rules", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: "demo-livra-security",
      firestore: { rules: await readFile("firestore.rules", "utf8") },
    });
  });
  afterAll(async () => {
    await env?.cleanup();
  });
  beforeEach(async () => {
    await env.clearFirestore();
  });
  const mobile = {
    id: "request",
    user_id: "owner",
    country: "KEN",
    provider: "MPESA_KEN",
    currency: "KES",
    amount: "100",
    phone: "254712345678",
    status: "pending",
    created_at: "2026-12-12T13:00:00Z",
  };
  it("allows an authenticated idempotency check for a missing request", async () => {
    const db = env.authenticatedContext("owner").firestore();
    for (const table of ["deposit_requests", "withdrawal_requests", "settlement_requests"])
      await assertSucceeds(getDoc(doc(db, table, "missing")));
  });
  it("allows an owner to save and read a pending deposit", async () => {
    const db = env.authenticatedContext("owner").firestore();
    await assertSucceeds(setDoc(doc(db, "deposit_requests/request"), mobile));
    await assertSucceeds(getDoc(doc(db, "deposit_requests/request")));
  });
  it("keeps deposits private from other users and signed-out visitors", async () => {
    await env.withSecurityRulesDisabled(async (c) =>
      setDoc(doc(c.firestore(), "deposit_requests/request"), mobile),
    );
    await assertFails(
      getDoc(doc(env.authenticatedContext("other").firestore(), "deposit_requests/request")),
    );
    await assertFails(
      getDoc(doc(env.unauthenticatedContext().firestore(), "deposit_requests/request")),
    );
  });
  it("does not let a user approve their own request", async () => {
    await env.withSecurityRulesDisabled(async (c) =>
      setDoc(doc(c.firestore(), "deposit_requests/request"), mobile),
    );
    await assertFails(
      updateDoc(doc(env.authenticatedContext("owner").firestore(), "deposit_requests/request"), {
        status: "completed",
      }),
    );
  });
  it("does not let users or anonymous visitors fabricate wallet credit", async () => {
    for (const c of [env.authenticatedContext("owner"), env.unauthenticatedContext()])
      await assertFails(
        setDoc(doc(c.firestore(), "transactions/fake"), {
          user_id: "owner",
          kind: "payin",
          amount: 100,
          currency: "KES",
          status: "successful",
        }),
      );
  });
  it("blocks forged card-transfer credit", async () => {
    await assertFails(
      setDoc(doc(env.authenticatedContext("owner").firestore(), "card_transfers/fake"), {
        user_id: "owner",
        amount: 100,
        direction: "pullout",
      }),
    );
  });
  it("allows review submission but prevents self-verification", async () => {
    await env.withSecurityRulesDisabled(async (c) =>
      setDoc(doc(c.firestore(), "profiles/owner"), {
        id: "owner",
        verification_status: "unverified",
        phone: "254712345678",
      }),
    );
    const ref = doc(env.authenticatedContext("owner").firestore(), "profiles/owner");
    await assertSucceeds(updateDoc(ref, { verification_status: "pending" }));
    await assertFails(updateDoc(ref, { verification_status: "verified" }));
  });
  it("keeps bank details private and immutable", async () => {
    const db = env.authenticatedContext("owner").firestore();
    const r = {
      id: "bank",
      user_id: "owner",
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
      status: "pending",
      created_at: mobile.created_at,
    };
    await assertSucceeds(setDoc(doc(db, "settlement_requests/bank"), r));
    await assertFails(
      getDoc(doc(env.authenticatedContext("other").firestore(), "settlement_requests/bank")),
    );
    await assertFails(updateDoc(doc(db, "settlement_requests/bank"), { status: "approved" }));
  });
  it("requires verification for withdrawal requests", async () => {
    const db = env.authenticatedContext("owner").firestore();
    await assertFails(setDoc(doc(db, "withdrawal_requests/request"), mobile));
    await env.withSecurityRulesDisabled(async (c) =>
      setDoc(doc(c.firestore(), "profiles/owner"), {
        id: "owner",
        verification_status: "verified",
      }),
    );
    await assertSucceeds(setDoc(doc(db, "withdrawal_requests/request"), mobile));
  });
  it("accepts a bank withdrawal only to the owner's own saved account", async () => {
    const account = (user_id: string) => ({ id: user_id, user_id, bank: "Bank", currency: "USD" });
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), "profiles/owner"), {
        id: "owner",
        verification_status: "verified",
      });
      await setDoc(doc(c.firestore(), "settlement_requests/mine"), account("owner"));
      await setDoc(doc(c.firestore(), "settlement_requests/theirs"), account("other"));
    });
    const db = env.authenticatedContext("owner").firestore();
    const r = {
      id: "bankout",
      user_id: "owner",
      method: "bank",
      settlement_id: "mine",
      bank: "Bank",
      account: "00123456",
      country: "United Kingdom",
      currency: "USD",
      amount: "250",
      status: "pending",
      created_at: mobile.created_at,
    };
    await assertFails(
      setDoc(doc(db, "withdrawal_requests/bankout"), { ...r, settlement_id: "theirs" }),
    );
    await assertFails(setDoc(doc(db, "withdrawal_requests/bankout"), { ...r, status: "approved" }));
    await assertSucceeds(setDoc(doc(db, "withdrawal_requests/bankout"), r));
  });
  it("keeps verification answers and documents private and locked after submission", async () => {
    const profile = (status: string) =>
      env.withSecurityRulesDisabled(async (c) =>
        setDoc(doc(c.firestore(), "profiles/owner"), { id: "owner", verification_status: status }),
      );
    await profile("unverified");
    const db = env.authenticatedContext("owner").firestore();
    const other = env.authenticatedContext("other").firestore();
    const request = { user_id: "owner", status: "draft", legal_name: "Acme Ltd" };
    const file = { user_id: "owner", kind: "identity", name: "id.jpg", data: "data:" };
    await assertSucceeds(setDoc(doc(db, "verification_requests/owner"), request));
    await assertSucceeds(setDoc(doc(db, "verification_files/owner_identity"), file));
    await assertSucceeds(getDoc(doc(db, "verification_requests/owner")));
    await assertFails(getDoc(doc(other, "verification_requests/owner")));
    await assertFails(getDoc(doc(other, "verification_files/owner_identity")));
    await assertFails(setDoc(doc(other, "verification_requests/owner"), request));
    await assertFails(
      setDoc(doc(db, "verification_requests/owner"), { ...request, status: "approved" }),
    );
    await profile("pending");
    await assertFails(setDoc(doc(db, "verification_requests/owner"), request));
    await assertFails(setDoc(doc(db, "verification_files/owner_identity"), file));
  });
  it("does not grant arbitrary collections through the owner wildcard", async () => {
    await assertFails(
      setDoc(doc(env.authenticatedContext("owner").firestore(), "admin_roles/owner"), {
        user_id: "owner",
        role: "admin",
      }),
    );
  });
});
