import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { COUNTRIES } from "@/lib/payments";
import { toE164 } from "@/lib/phone";
import { PhoneInput } from "@/components/phone-input";

export const Route = createFileRoute("/auth")({
  validateSearch: z.object({ mode: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Sign in or sign up — Livra Payment" },
      { name: "description", content: "Create your Livra Payment account and start accepting payments." },
      { property: "og:title", content: "Sign in or sign up — Livra Payment" },
      { property: "og:description", content: "Create your Livra Payment account and start accepting payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const signupSchema = z.object({
  full_name: z.string().trim().min(2).max(100),
  business_name: z.string().trim().min(2).max(120),
  country: z.string().min(2).max(3),
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/, "Enter a valid phone number for the selected country"),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(72),
});

function AuthPage() {
  const { mode } = Route.useSearch();
  const isSignup = mode === "signup";
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    try {
      if (isSignup) {
        const phone = toE164(f["phone_national"] ?? "", f["phone_country"] ?? "") ?? "";
        const parsed = signupSchema.safeParse({ ...f, phone });
        if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Check your details"); return; }
        const { email, password, ...meta } = parsed.data;
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + "/dashboard", data: meta } });
        if (error) { toast.error(error.message); return; }
        if (data.session) navigate({ to: "/dashboard" }); else setSent(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: f["email"] ?? "", password: f["password"] ?? "" });
        if (error) { toast.error(error.message); return; }
        navigate({ to: "/dashboard" });
      }
    } finally { setBusy(false); }
  }

  const input = "w-full border-0 border-b-2 border-input bg-transparent px-1 py-2 text-center text-sm outline-hidden transition-colors focus:border-primary";
  const label = "block text-center text-xs font-medium text-muted-foreground";
  const tab = (active: boolean) =>
    `rounded-t-md border border-b-0 px-5 py-2.5 text-sm font-semibold ${active ? "-mb-px border-border bg-card text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`;
  const pill = "absolute h-24 rotate-[-38deg] rounded-full";
  return (
    <div className="min-h-screen bg-card font-sans">
      <div className="grid min-h-screen w-full gap-3 p-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-0 lg:p-4">
        <aside className="bg-auth-panel relative flex rounded-3xl lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] flex-col items-center justify-between gap-10 overflow-hidden p-7 text-center text-primary-foreground sm:p-10">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <span className={`${pill} -top-6 right-40 w-80 bg-primary-foreground/10`} />
            <span className={`${pill} top-10 -right-16 w-96 bg-primary/70`} />
            <span className={`${pill} top-40 -right-24 w-80 bg-accent/25`} />
            <span className={`${pill} top-52 right-24 w-72 border-2 border-accent/40`} />
            <span className={`${pill} -bottom-10 right-6 w-72 bg-primary-foreground/10`} />
            <span className={`${pill} -bottom-16 -right-20 w-72 bg-primary/60`} />
          </div>
          <Link to="/" className="relative flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-accent-foreground">L</span> LIVRA PAYMENT
          </Link>
          <div className="relative flex flex-col items-center">
            <h2 className="max-w-xl text-3xl font-extrabold leading-tight sm:text-5xl xl:text-6xl">Manage all your online payment in one place</h2>
            <p className="mt-4 text-base font-semibold uppercase tracking-widest text-accent sm:text-xl">Trusted and secure</p>
            <Link to="/" className="mt-6 inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground">
              <ArrowLeft className="h-4 w-4" /> Back to home
            </Link>
          </div>
          <p className="relative hidden text-sm font-semibold text-primary-foreground/80 lg:block">Free account · No card needed</p>
        </aside>

        <main className="flex flex-col items-center justify-center px-5 py-6 sm:px-8 lg:py-2">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-secondary text-primary"><UserRound className="h-7 w-7" /></span>
          <div className={`mt-4 w-full ${isSignup ? "max-w-lg" : "max-w-md"}`}>
            <nav className="flex justify-center gap-1" aria-label="Account">
              <Link to="/auth" search={{}} className={tab(!isSignup)} aria-current={!isSignup ? "page" : undefined}>Sign in</Link>
              <Link to="/auth" search={{ mode: "signup" }} className={tab(isSignup)} aria-current={isSignup ? "page" : undefined}>Sign up</Link>
            </nav>
            <div className="rounded-md border border-border px-5 py-6 sm:px-7">
              {sent ? (
                <div className="text-center">
                  <h1 className="text-2xl font-semibold">Check your email</h1>
                  <p className="mt-2 text-sm text-muted-foreground">We sent you a confirmation link. Open it to activate your account.</p>
                </div>
              ) : (
                <>
                  <h1 className="text-center text-xl font-semibold">{isSignup ? "Create your account" : "Welcome back"}</h1>
                  <p className="mt-1 text-center text-sm text-muted-foreground">{isSignup ? "Free to start, no card needed." : "Sign in to your dashboard."}</p>
                  <form onSubmit={onSubmit} className={`mt-5 grid gap-x-5 gap-y-4 ${isSignup ? "sm:grid-cols-2" : ""}`}>
                    {isSignup && (
                      <>
                        <label className={label}>Full name<input name="full_name" className={input} required /></label>
                        <label className={label}>Business name<input name="business_name" className={input} required /></label>
                        <label className={label}>Country
                          <select name="country" className={input} defaultValue="KE">
                            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                          </select>
                        </label>
                        <PhoneInput />
                      </>
                    )}
                    <label className={label}>Email<input name="email" type="email" autoComplete="email" className={input} required /></label>
                    <label className={label}>{isSignup ? "Password (8+ characters)" : "Password"}<input name="password" type="password" autoComplete={isSignup ? "new-password" : "current-password"} className={input} required /></label>
                    <div className="text-center sm:col-span-full">
                      <button disabled={busy} className="w-full max-w-56 rounded-md bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">
                        {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
