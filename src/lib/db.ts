/**
 * Firebase data layer: Firebase Authentication for sign-in and Cloud Firestore for every table.
 * It mirrors the small part of the Supabase client API the app uses, so screens keep the same calls.
 * Uploaded files are kept in the Firestore "files" collection as data URLs until Firebase Storage is enabled.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut as fbSignOut,
  updatePassword, onAuthStateChanged, type Auth, type User,
} from "firebase/auth";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where,
  runTransaction, writeBatch, limit, type Firestore, type QueryConstraint,
} from "firebase/firestore";
import { firebaseConfig } from "@/lib/firebase-config";
import { hex, now, ownerCol, prepareInsert, transferBalances, type Row } from "@/lib/db-rules";

let app: FirebaseApp | null = null;
function fb(): { auth: Auth; db: Firestore } {
  if (typeof window === "undefined") throw new Error("Not available on the server");
  if (!app) {
    app = getApps()[0] ?? initializeApp(firebaseConfig);
    void import("firebase/analytics").then(async (a) => { if (await a.isSupported() && app) a.getAnalytics(app); }).catch(() => undefined);
  }
  return { auth: getAuth(app), db: getFirestore(app) };
}
async function currentUser(): Promise<User | null> {
  if (typeof window === "undefined") return null;
  const { auth } = fb();
  await auth.authStateReady();
  return auth.currentUser;
}

/** Used only to attach the Firebase session to authenticated server calls. */
export async function firebaseIdToken(): Promise<string | null> {
  const user = await currentUser();
  return user ? user.getIdToken() : null;
}

const err = (message: string) => ({ message, code: "firebase", details: "", hint: "", name: "FirebaseError" });
const friendly = (e: unknown) => {
  const code = (e as { code?: string })?.code ?? "";
  const map: Record<string, string> = {
    "auth/email-already-in-use": "An account with this email already exists",
    "auth/invalid-credential": "Invalid login credentials",
    "auth/wrong-password": "Invalid login credentials",
    "auth/user-not-found": "Invalid login credentials",
    "auth/weak-password": "Password must be at least 8 characters",
    "auth/invalid-email": "Enter a valid email address",
    "auth/requires-recent-login": "Sign in again before changing your password",
    "auth/operation-not-allowed": "Email sign-in is not turned on for this app yet",
    "permission-denied": "You don't have permission to do that",
  };
  return err(map[code] ?? (e instanceof Error ? e.message : "Something went wrong"));
};
const publicUser = (u: User) => ({ id: u.uid, email: u.email ?? "", user_metadata: {}, created_at: u.metadata.creationTime ?? now(), aud: "authenticated", app_metadata: {} });

async function isVerified(db: Firestore, uid: string) {
  const p = await getDoc(doc(db, "profiles", uid));
  return p.exists() && p.data()["verification_status"] === "verified";
}

type Filter = (r: Row) => boolean;
type Result = { data: unknown; error: ReturnType<typeof err> | null };

class Query implements PromiseLike<Result> {
  private eqs: [string, unknown][] = [];
  private filters: Filter[] = [];
  private orders: [string, boolean][] = [];
  private op: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private returning = false;
  private mode: "one" | "maybe" | null = null;
  constructor(private table: string, private admin = false) {}

  select(_cols?: string) { if (this.op !== "select") this.returning = true; return this; }
  insert(v: Row | Row[]) { this.op = "insert"; this.payload = v; return this; }
  update(v: Row) { this.op = "update"; this.payload = v; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c: string, v: unknown) { this.eqs.push([c, v]); return this; }
  not(c: string, op: string, v: unknown) { this.filters.push((r) => (op === "is" && v === null ? r[c] != null : r[c] !== v)); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending ?? true]); return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  single() { this.mode = "one"; return this; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  then<A = any, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(ok, bad);
  }

  private async matching(db: Firestore, uid: string) {
    const cs: QueryConstraint[] = this.eqs.map(([c, v]) => where(c, "==", v));
    if (!this.admin) cs.push(where(ownerCol(this.table), "==", uid));
    const snap = await getDocs(query(collection(db, this.table), ...cs));
    return snap.docs.map((d) => ({ ...d.data(), id: d.data()["id"] ?? d.id }) as Row).filter((r) => this.filters.every((f) => f(r)));
  }

  private async run(): Promise<Result> {
    try {
      const { db } = fb();
      const user = await currentUser();
      if (!user && !this.admin) throw new Error("Sign in required");
      const uid = user?.uid ?? "";
      if (this.table === "transactions" && this.op !== "select") throw new Error("Payments can only be credited by admin after verification. Use Deposit or Withdraw to submit a request.");
      let out: Row[];
      if (this.op === "insert") {
        const list = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}];
        const needVerify = this.table === "transactions" && list.some((v) => v["kind"] !== "payin");
        const verified = needVerify ? await isVerified(db, uid) : false;
        out = [];
        for (const v of list) {
          let walletExists = false;
          if (this.table === "wallets") {
            const w = await getDocs(query(collection(db, "wallets"), where("user_id", "==", uid), where("currency", "==", v["currency"])));
            walletExists = !w.empty;
          }
          const r = prepareInsert(this.table, uid, v, this.admin, { verified, walletExists });
          await setDoc(doc(db, this.table, String(r["id"])), r);
          out.push(r);
        }
      } else if (this.op === "update") {
        const v = { ...(this.payload as Row) };
        if (this.table === "profiles") { delete v["verification_status"]; delete v["phone"]; }
        delete v["id"];
        out = await this.matching(db, uid);
        for (const r of out) { await updateDoc(doc(db, this.table, String(r["id"])), v); Object.assign(r, v); }
      } else if (this.op === "delete") {
        out = await this.matching(db, uid);
        const gone = new Set(out.map((r) => String(r["id"])));
        if (this.table === "content_items") {
          const all = await getDocs(query(collection(db, "content_items"), where("user_id", "==", uid)));
          const rows = all.docs.map((d) => d.data() as Row);
          const kill = (id: string) => rows.filter((r) => r["parent_id"] === id).forEach((c) => { gone.add(String(c["id"])); kill(String(c["id"])); });
          [...gone].forEach(kill);
        }
        const b = writeBatch(db);
        gone.forEach((id) => b.delete(doc(db, this.table, id)));
        await b.commit();
      } else {
        out = await this.matching(db, uid);
        for (const [c, asc] of [...this.orders].reverse()) {
          out.sort((a, b) => { const x = a[c] as never, y = b[c] as never; return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1); });
        }
      }
      if (this.op !== "select" && !this.returning) return { data: null, error: null };
      if (this.mode) {
        if (this.mode === "one" && out.length !== 1) throw new Error("Record not found");
        return { data: out[0] ?? null, error: null };
      }
      return { data: out, error: null };
    } catch (e) {
      return { data: null, error: friendly(e) };
    }
  }
}

type AuthEvent = "INITIAL_SESSION" | "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
const listeners = new Set<(e: AuthEvent) => void>();
const emit = (e: AuthEvent) => listeners.forEach((l) => l(e));

const auth = {
  async getUser() { const u = await currentUser(); return { data: { user: u ? publicUser(u) : null }, error: null }; },
  async getSession() { const u = await currentUser(); return { data: { session: u ? { user: publicUser(u) } : null }, error: null }; },
  async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Record<string, unknown> } }) {
    if (password.length < 8) return { data: { user: null, session: null }, error: err("Password must be at least 8 characters") };
    try {
      const { auth: a, db } = fb();
      const { user } = await createUserWithEmailAndPassword(a, email.trim().toLowerCase(), password);
      const meta = options?.data ?? {};
      await setDoc(doc(db, "profiles", user.uid), {
        id: user.uid, full_name: meta["full_name"] ?? null, business_name: meta["business_name"] ?? null, country: meta["country"] ?? null,
        phone: meta["phone"] ?? null, logo_url: null, website: null, support_email: null, verification_status: "unverified", created_at: now(),
      });
      emit("SIGNED_IN");
      return { data: { user: publicUser(user), session: { user: publicUser(user) } }, error: null };
    } catch (e) { return { data: { user: null, session: null }, error: friendly(e) }; }
  },
  async signInWithPassword({ email, password }: { email: string; password: string }) {
    try {
      const { user } = await signInWithEmailAndPassword(fb().auth, email.trim().toLowerCase(), password);
      emit("SIGNED_IN");
      return { data: { user: publicUser(user), session: { user: publicUser(user) } }, error: null };
    } catch (e) { return { data: { user: null, session: null }, error: friendly(e) }; }
  },
  async updateUser({ password }: { password?: string }) {
    const u = await currentUser();
    if (!u) return { data: { user: null }, error: err("Sign in required") };
    try {
      if (password) { if (password.length < 8) return { data: { user: null }, error: err("Password must be at least 8 characters") }; await updatePassword(u, password); }
      emit("USER_UPDATED");
      return { data: { user: publicUser(u) }, error: null };
    } catch (e) { return { data: { user: null }, error: friendly(e) }; }
  },
  async signOut() { await fbSignOut(fb().auth); emit("SIGNED_OUT"); return { error: null }; },
  onAuthStateChange(cb: (e: AuthEvent) => void) {
    listeners.add(cb);
    let stop = () => {};
    if (typeof window !== "undefined") { let first = true; stop = onAuthStateChanged(fb().auth, () => { if (first) { first = false; cb("INITIAL_SESSION"); } }); }
    return { data: { subscription: { unsubscribe: () => { listeners.delete(cb); stop(); } } } };
  },
};

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const u = await currentUser();
  if (!u) return { data: null, error: err("Sign in required") };
  try {
    const { db } = fb();
    if (name === "submit_verification") {
      const ref = doc(db, "profiles", u.uid);
      const p = await getDoc(ref);
      if (p.exists() && p.data()["verification_status"] === "unverified") await updateDoc(ref, { verification_status: "pending" });
      return { data: null, error: null };
    }
    if (name === "issue_api_key") {
      const ref = doc(db, "api_keys", u.uid);
      const have = await getDoc(ref);
      if (have.exists() && !args["p_rotate"]) return { data: null, error: null };
      const secret = "sk_live_" + hex(32) + hex(32);
      if (have.exists()) await updateDoc(ref, { secret_hint: secret.slice(-4), rotated_at: now() });
      else await setDoc(ref, { id: u.uid, user_id: u.uid, publishable_key: "pk_live_" + hex(32), secret_hint: secret.slice(-4), rotated_at: now(), created_at: now() });
      return { data: secret, error: null };
    }
    if (name === "transfer_card_funds") {
      const dir = String(args["p_direction"]); const amount = Number(args["p_amount"]);
      if (!(amount > 0)) throw new Error("Enter an amount above zero");
      const cs = await getDoc(doc(db, "virtual_cards", String(args["p_card_id"])));
      const c = cs.data() as Row | undefined;
      if (!c || c["user_id"] !== u.uid) throw new Error("Card not found");
      if (!(await isVerified(db, u.uid))) throw new Error("Verify your account before transferring card funds");
      if (c["frozen"]) throw new Error("Unfreeze this card before transferring funds");
      const cur = c["currency"];
      const mine = (t: string) => getDocs(query(collection(db, t), where("user_id", "==", u.uid), where("currency", "==", cur))).then((s) => s.docs.map((d) => d.data() as Row));
      const [tx, tr] = await Promise.all([mine("transactions"), mine("card_transfers")]);
      const { wallet, card } = transferBalances(tx, tr, c["id"]);
      if (dir === "topup" && amount > wallet) throw new Error(`Not enough funds in your ${String(cur)} wallet`);
      if (dir === "pullout" && amount > card) throw new Error("Not enough funds on this card");
      const ref = "CT" + hex(12).toUpperCase();
      const id = crypto.randomUUID();
      await runTransaction(db, async (t) => { t.set(doc(db, "card_transfers", id), { id, user_id: u.uid, card_id: c["id"], direction: dir, amount, currency: cur, reference: ref, created_at: now() }); });
      return { data: ref, error: null };
    }
    throw new Error(`Unknown action ${name}`);
  } catch (e) { return { data: null, error: friendly(e) }; }
}

const MAX_FILE = 700 * 1024;
const readAsDataUrl = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("Could not read the file")); r.readAsDataURL(f); });
const fileId = (bucket: string, p: string) => `${bucket}__${p}`.replace(/\//g, "__");

const storage = {
  from(bucket: string) {
    return {
      async upload(path: string, file: Blob) {
        try {
          if (file.size > MAX_FILE) throw new Error("Files must be under 700 KB for now");
          const u = await currentUser();
          await setDoc(doc(fb().db, "files", fileId(bucket, path)), { user_id: u?.uid ?? null, bucket, path, data: await readAsDataUrl(file), created_at: now() });
          return { data: { path }, error: null };
        } catch (e) { return { data: null, error: friendly(e) }; }
      },
      async createSignedUrl(path: string, _expires?: number) {
        try {
          const f = await getDoc(doc(fb().db, "files", fileId(bucket, path)));
          return f.exists() ? { data: { signedUrl: String(f.data()["data"]) }, error: null } : { data: null, error: err("File not found") };
        } catch (e) { return { data: null, error: friendly(e) }; }
      },
      async remove(paths: string[]) {
        try { await Promise.all(paths.map((p) => deleteDoc(doc(fb().db, "files", fileId(bucket, p))))); return { data: [], error: null }; }
        catch (e) { return { data: null, error: friendly(e) }; }
      },
    };
  },
};

/* ---------------- Business verification (private to the owner and the admin) ---------------- */

/** Photos are shrunk in the browser so a clear ID photo fits the document size limit. */
async function shrinkImage(file: Blob): Promise<string> {
  if (!file.type.startsWith("image/")) {
    if (file.size > MAX_FILE) throw new Error("Documents must be under 700 KB. Upload a photo or a smaller PDF.");
    return readAsDataUrl(file);
  }
  const bitmap = await createImageBitmap(file);
  for (const [side, quality] of [[1600, 0.8], [1200, 0.65], [900, 0.5]] as const) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length < MAX_FILE * 1.3) return data;
  }
  throw new Error("This photo is too large. Try a smaller one.");
}
const verificationDenied = (e: unknown) => {
  const code = (e as { code?: string } | null)?.code ?? "";
  return new Error(code.includes("permission-denied") ? "Verification could not be saved. The updated Firebase rules must be published first." : friendly(e).message);
};
async function verificationRef() {
  const user = await currentUser();
  if (!user) throw new Error("Sign in required");
  return { user, ref: doc(fb().db, "verification_requests", user.uid) };
}
export async function loadVerification(): Promise<Record<string, string>> {
  const { ref } = await verificationRef();
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() as Record<string, string>) : {};
  } catch (e) { throw verificationDenied(e); }
}
export async function saveVerification(values: Record<string, string>) {
  const { user, ref } = await verificationRef();
  try { await setDoc(ref, { ...values, user_id: user.uid, status: "draft", updated_at: now() }, { merge: true }); }
  catch (e) { throw verificationDenied(e); }
}
export async function saveVerificationDocument(kind: string, file: File) {
  const { user } = await verificationRef();
  const data = await shrinkImage(file);
  try {
    await setDoc(doc(fb().db, "verification_files", `${user.uid}_${kind}`), { user_id: user.uid, kind, name: file.name.slice(0, 120), data, created_at: now() });
  } catch (e) { throw verificationDenied(e); }
  await saveVerification({ [`doc_${kind}`]: file.name.slice(0, 120) });
}
/** Stores the finished application, then moves the account to "pending" for the admin to review. */
export async function submitVerification() {
  const { user, ref } = await verificationRef();
  try {
    await setDoc(ref, { user_id: user.uid, status: "submitted", submitted_at: now() }, { merge: true });
    const profile = doc(fb().db, "profiles", user.uid);
    const p = await getDoc(profile);
    if (p.exists() && p.data()["verification_status"] === "unverified") await updateDoc(profile, { verification_status: "pending" });
  } catch (e) { throw verificationDenied(e); }
}

const client = { auth, rpc, storage, from: (t: string) => new Query(t) };

/** Drop-in for the Supabase browser client, backed by Firebase. */
export const supabase = client as unknown as SupabaseClient<Database>;
/** Unscoped access for the public payment page (reads a business's link and records a payment). */
export const publicDb = { from: (t: string) => new Query(t, true), storage };

/** Private, bounded request history; never mixed into the spendable ledger. */
export async function paymentRequestHistory(table: "deposit_requests" | "withdrawal_requests" | "settlement_requests") {
  const user = await currentUser();
  if (!user) throw new Error("Sign in required");
  const snapshot = await getDocs(query(collection(fb().db, table), where("user_id", "==", user.uid), limit(100)));
  return snapshot.docs.map(d => ({ ...d.data(), id: d.id }) as import("./pawapay").PaymentRequest).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
