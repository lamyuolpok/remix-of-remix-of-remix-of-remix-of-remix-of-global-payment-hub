import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { BookOpen, Building2, Copy, ExternalLink, KeyRound, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, Upload, UserPlus, Webhook } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { COUNTRIES } from "@/lib/payments";
import { DEV_VIEWS, SECTIONS, SETTINGS_VIEWS, TEAM_ROLES, WEBHOOK_EVENTS, isWebhookUrl, roleAccess, sectionLabel } from "@/lib/account";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const card = "rounded-[8px] bg-card p-5";
const input = "w-full rounded-[6px] border border-input bg-card px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring";
const lbl = "text-xs text-muted-foreground";
const copy = (v: string, what: string) => { navigator.clipboard.writeText(v); toast.success(`${what} copied`); };

export function StatusBadge({ status }: { status: string }) {
  const cls = status === "verified" ? "bg-success text-primary-foreground" : status === "pending" ? "bg-secondary text-primary" : "bg-muted text-muted-foreground border border-border";
  return <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${cls}`}>{status}</span>;
}

function SubNav({ tab, view, views }: { tab: string; view: string; views: readonly (readonly [string, string])[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto md:hidden">
      {views.map(([v, l]) => <Link key={v} to="/dashboard" search={{ tab, view: v }} className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${view === v ? "bg-primary text-primary-foreground" : "bg-card"}`}>{l}</Link>)}
      {tab === "developer" && <Link to="/docs" className="shrink-0 rounded-full bg-card px-3 py-1.5 text-xs">API docs</Link>}
    </div>
  );
}

/* ---------------- Developer ---------------- */

export function Developer({ view }: { view: string }) {
  const v = view === "webhooks" ? "webhooks" : "keys";
  return (
    <div className="space-y-4">
      <SubNav tab="developer" view={v} views={DEV_VIEWS} />
      {v === "webhooks" ? <Webhooks /> : <ApiKeys />}
    </div>
  );
}

function ApiKeys() {
  const qc = useQueryClient();
  const [secret, setSecret] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  // The key pair exists from the first visit; the secret is only readable right after it is made or rotated.
  const key = useQuery({
    queryKey: ["api-key"], staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: async () => {
      const made = await supabase.rpc("issue_api_key", { p_rotate: false });
      if (made.error) throw made.error;
      const { data, error } = await supabase.from("api_keys").select("publishable_key, secret_hint, rotated_at").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Your API key could not be loaded");
      return { ...data, fresh: made.data as string | null };
    },
  });
  const rotate = useMutation({
    mutationFn: async () => { const { data, error } = await supabase.rpc("issue_api_key", { p_rotate: true }); if (error) throw error; return data as string; },
    onSuccess: (s) => { setSecret(s); setConfirm(false); toast.success("Secret key rotated"); qc.invalidateQueries({ queryKey: ["api-key"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (key.isError) return <p className={card + " text-sm text-destructive"}>{key.error.message}</p>;
  if (!key.data) return <p className={card + " text-sm text-muted-foreground"}>Loading your API keys…</p>;
  const shown = secret ?? key.data.fresh;
  const row = "mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-[6px] bg-muted px-3 py-2";
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card + " min-w-0 space-y-4"}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h2 className="flex min-w-0 items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 shrink-0 text-primary" />API keys</h2>
          <Button size="sm" variant="outline" className="rounded-[6px] text-foreground" onClick={() => setConfirm(true)}><RefreshCw />Rotate key</Button>
        </div>
        <div>
          <p className={lbl}>Publishable key</p>
          <div className={row}>
            <code className="truncate font-mono text-xs">{key.data.publishable_key}</code>
            <button onClick={() => copy(key.data.publishable_key, "Publishable key")} className="rounded-full bg-card p-1.5" aria-label="Copy publishable key"><Copy className="h-3.5 w-3.5" /></button>
          </div>
        </div>
        <div>
          <p className={lbl}>Secret key</p>
          <div className={row}>
            <code className="truncate font-mono text-xs" data-testid="secret-key">{shown ?? `sk_live_${"•".repeat(20)}${key.data.secret_hint}`}</code>
            {shown && <button onClick={() => copy(shown, "Secret key")} className="rounded-full bg-card p-1.5" aria-label="Copy secret key"><Copy className="h-3.5 w-3.5" /></button>}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{shown ? "Copy it now. For your security it is shown only this once." : "Hidden for your security. Rotate to get a new secret key."}</p>
        </div>
        <p className="text-xs text-muted-foreground">Last rotated {new Date(key.data.rotated_at).toLocaleString()}</p>
      </div>
      <div className={card + " min-w-0"}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h2 className="font-semibold">Quick start</h2>
          <Button asChild size="sm" variant="ghost"><Link to="/docs"><BookOpen />API docs</Link></Button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-[6px] bg-ink p-4 font-mono text-xs text-ink-foreground">{`curl https://api.livrapayment.com/v1/payins \\
  -H "Authorization: Bearer sk_live_..." \\
  -d amount=4500 -d currency=KES \\
  -d method=mpesa -d phone=+254712345678`}</pre>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rotate your secret key?</AlertDialogTitle>
            <AlertDialogDescription>The current secret key stops working immediately. Anything that uses it must be updated with the new key.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={rotate.isPending} onClick={(e) => { e.preventDefault(); rotate.mutate(); }}>{rotate.isPending ? "Rotating…" : "Yes, rotate key"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Webhooks() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<string[]>([]);
  const hooks = useQuery({ queryKey: ["webhooks"], queryFn: async () => {
    const { data, error } = await supabase.from("webhook_endpoints").select("id, url, events, secret, active, created_at").order("created_at", { ascending: false });
    if (error) throw error;
    return data ?? [];
  } });
  const done = () => qc.invalidateQueries({ queryKey: ["webhooks"] });
  const add = useMutation({
    mutationFn: async (url: string) => { const { error } = await supabase.from("webhook_endpoints").insert({ url, events }); if (error) throw error; },
    onSuccess: () => { toast.success("Webhook added"); setOpen(false); setEvents([]); done(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async (h: { id: string; active: boolean }) => { const { error } = await supabase.from("webhook_endpoints").update({ active: !h.active }).eq("id", h.id); if (error) throw error; },
    onSuccess: done, onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("webhook_endpoints").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Webhook removed"); done(); }, onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className={card + " min-w-0"}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold"><Webhook className="h-4 w-4 shrink-0 text-primary" />Webhooks</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Addresses on your server that are told when something happens on your account.</p>
        </div>
        <Button size="sm" className="rounded-[6px]" onClick={() => setOpen(true)}><Plus />Add webhook</Button>
      </div>
      {hooks.isError && <p className="mt-4 text-sm text-destructive">{hooks.error.message}</p>}
      {hooks.data?.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No webhooks yet. Add the address that should receive your events.</p>}
      <ul className="mt-4 space-y-2">
        {(hooks.data ?? []).map((h) => (
          <li key={h.id} className="rounded-[6px] border border-border p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <p className="truncate font-mono text-xs font-semibold">{h.url}</p>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${h.active ? "bg-success text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{h.active ? "Active" : "Paused"}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">{h.events.map((e) => <span key={e} className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px]">{e}</span>)}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="rounded-[6px] text-foreground" onClick={() => copy(h.secret, "Signing secret")}><Copy />Copy signing secret</Button>
              <Button size="sm" variant="outline" className="rounded-[6px] text-foreground" onClick={() => toggle.mutate(h)}>{h.active ? "Pause" : "Resume"}</Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove.mutate(h.id)}><Trash2 />Remove</Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add webhook</DialogTitle><DialogDescription>Enter a secure address and choose the events it should receive.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const url = String(new FormData(e.currentTarget).get("url") ?? "").trim();
            if (!isWebhookUrl(url)) { toast.error("Enter a full address that starts with https://"); return; }
            if (events.length === 0) { toast.error("Choose at least one event"); return; }
            add.mutate(url);
          }}>
            <div><label className={lbl} htmlFor="wh-url">Endpoint address</label><input id="wh-url" name="url" type="url" required maxLength={500} placeholder="https://yourdomain.com/webhooks/livra" className={input} /></div>
            <fieldset>
              <legend className={lbl}>Events</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {WEBHOOK_EVENTS.map(([id, label]) => (
                  <label key={id} className="flex items-center gap-2 rounded-[6px] border border-border px-3 py-2 text-sm">
                    <Checkbox checked={events.includes(id)} onCheckedChange={(c) => setEvents(c === true ? [...events, id] : events.filter((x) => x !== id))} />{label}
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" disabled={add.isPending} className="w-full rounded-[6px]">{add.isPending ? "Adding…" : "Add webhook"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- Settings ---------------- */

type Profile = { id: string; email: string; full_name?: string | null | undefined; business_name?: string | null | undefined; country?: string | null | undefined; phone?: string | null | undefined; logo_url?: string | null | undefined; website?: string | null | undefined; support_email?: string | null | undefined; verification_status?: string | undefined };

export function SettingsView({ profile, view }: { profile: Profile | undefined; view: string }) {
  if (!profile) return null;
  const v = SETTINGS_VIEWS.some(([id]) => id === view) ? view : "profile";
  return (
    <div className="space-y-4">
      <SubNav tab="settings" view={v} views={SETTINGS_VIEWS} />
      {v === "team" ? <Team /> : v === "security" ? <Security email={profile.email} /> : v === "verification" ? <Verify status={profile.verification_status ?? "unverified"} /> : <BusinessProfile profile={profile} />}
    </div>
  );
}

const profileSchema = z.object({
  business_name: z.string().trim().min(2, "Enter your business name").max(80),
  full_name: z.string().trim().min(2, "Enter the account holder name").max(80),
  website: z.string().trim().max(200).refine((v) => v === "" || /^https?:\/\/\S+\.\S+$/.test(v), "Website must start with http:// or https://"),
  support_email: z.string().trim().max(160).refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid support email"),
});

function BusinessProfile({ profile }: { profile: Profile }) {
  const qc = useQueryClient();
  const [country, setCountry] = useState(profile.country ?? "KE");
  const [busy, setBusy] = useState(false);
  const saved = () => qc.invalidateQueries({ queryKey: ["profile"] });
  const save = useMutation({
    mutationFn: async (v: z.infer<typeof profileSchema>) => {
      const { error } = await supabase.from("profiles").update({ ...v, website: v.website || null, support_email: v.support_email || null, country }).eq("id", profile.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Business profile saved"); saved(); },
    onError: (e: Error) => toast.error(e.message),
  });
  async function setLogo(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) { toast.error("Choose an image under 5 MB"); return; }
    setBusy(true);
    try {
      const path = `${profile.id}/business/logo-${Date.now()}.${file.name.split(".").pop() ?? "png"}`;
      const up = await supabase.storage.from("card-designs").upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const s = await supabase.storage.from("card-designs").createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
      if (s.error) throw s.error;
      const { error } = await supabase.from("profiles").update({ logo_url: s.data.signedUrl }).eq("id", profile.id);
      if (error) throw error;
      toast.success("Logo updated"); saved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
    setBusy(false);
  }
  async function removeLogo() {
    const { error } = await supabase.from("profiles").update({ logo_url: null }).eq("id", profile.id);
    if (error) toast.error(error.message); else { toast.success("Logo removed"); saved(); }
  }
  return (
    <form className={card + " max-w-3xl space-y-5"} onSubmit={(e) => {
      e.preventDefault();
      const r = profileSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
      if (!r.success) { toast.error(r.error.issues[0]?.message ?? "Check your details"); return; }
      save.mutate(r.data);
    }}>
      <h2 className="font-semibold">Business profile</h2>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
        <span className="grid h-20 w-20 place-items-center overflow-hidden rounded-[8px] border border-border bg-muted">
          {profile.logo_url ? <img src={profile.logo_url} alt="Business logo" className="h-full w-full object-contain" /> : <Building2 className="h-7 w-7 text-muted-foreground" />}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium">Business logo</p>
          <p className="text-xs text-muted-foreground">Square image, up to 5 MB. Shown in your dashboard.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-[6px] bg-secondary px-3 py-2 text-sm"><Upload className="h-4 w-4" />{busy ? "Uploading…" : profile.logo_url ? "Change logo" : "Upload logo"}<input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => setLogo(e.target.files?.[0])} /></label>
            {profile.logo_url && <button type="button" onClick={removeLogo} className="rounded-[6px] px-3 py-2 text-sm text-destructive hover:bg-muted">Remove</button>}
          </div>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className={lbl} htmlFor="s-biz">Business name</label><input id="s-biz" name="business_name" defaultValue={profile.business_name ?? ""} className={input} required /></div>
        <div><label className={lbl} htmlFor="s-name">Account holder name</label><input id="s-name" name="full_name" defaultValue={profile.full_name ?? ""} className={input} required /></div>
        <div>
          <p className={lbl}>Country</p>
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger aria-label="Country" className="h-10 w-full rounded-[6px] bg-card"><SelectValue /></SelectTrigger>
            <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div><label className={lbl} htmlFor="s-web">Website</label><input id="s-web" name="website" defaultValue={profile.website ?? ""} placeholder="https://yourbusiness.com" className={input} /></div>
        <div><label className={lbl} htmlFor="s-support">Support email</label><input id="s-support" name="support_email" type="email" defaultValue={profile.support_email ?? ""} placeholder="support@yourbusiness.com" className={input} /></div>
        <div><p className={lbl}>Sign-in email</p><p className="truncate py-2.5 text-sm">{profile.email}</p></div>
        <div><p className={lbl}>Phone</p><p className="truncate py-2.5 text-sm">{profile.phone || "—"}</p></div>
      </div>
      <Button type="submit" disabled={save.isPending} className="rounded-[6px]">{save.isPending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}

type Member = { id: string; email: string; full_name: string; role: string; access: string[]; status: string };

function Team() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Member | "new" | null>(null);
  const team = useQuery({ queryKey: ["team"], queryFn: async () => {
    const { data, error } = await supabase.from("team_members").select("id, email, full_name, role, access, status").order("created_at");
    if (error) throw error;
    return (data ?? []) as Member[];
  } });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("team_members").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Team member removed"); qc.invalidateQueries({ queryKey: ["team"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className={card + " min-w-0"}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Team</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Add people, give each a role and choose what they can access.</p>
        </div>
        <Button size="sm" className="rounded-[6px]" onClick={() => setEditing("new")}><UserPlus />Add member</Button>
      </div>
      {team.isError && <p className="mt-4 text-sm text-destructive">{team.error.message}</p>}
      {team.data?.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No team members yet.</p>}
      <ul className="mt-4 space-y-2">
        {(team.data ?? []).map((m) => (
          <li key={m.id} className="rounded-[6px] border border-border p-3">
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-[6px] bg-secondary text-sm font-semibold uppercase text-primary">{m.full_name.slice(0, 1)}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{m.full_name}</p>
                <p className="truncate text-xs text-muted-foreground">{m.email}</p>
              </div>
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-foreground">{m.role}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {m.access.length === 0 ? <span className="text-xs text-muted-foreground">No access selected</span> : m.access.map((a) => <span key={a} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{sectionLabel(a)}</span>)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] capitalize text-muted-foreground">{m.status}</span>
              <Button size="sm" variant="outline" className="rounded-[6px] text-foreground" onClick={() => setEditing(m)}><Pencil />Edit</Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove.mutate(m.id)}><Trash2 />Remove</Button>
            </div>
          </li>
        ))}
      </ul>
      {editing && <MemberDialog key={editing === "new" ? "new" : editing.id} member={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const memberSchema = z.object({ full_name: z.string().trim().min(2, "Enter the member's name").max(80), email: z.string().trim().toLowerCase().email("Enter a valid email").max(160) });

function MemberDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [role, setRole] = useState(member?.role ?? "Viewer");
  const [access, setAccess] = useState<string[]>(member?.access ?? roleAccess("Viewer"));
  const save = useMutation({
    mutationFn: async (v: z.infer<typeof memberSchema>) => {
      const { error } = member
        ? await supabase.from("team_members").update({ full_name: v.full_name, role, access }).eq("id", member.id)
        : await supabase.from("team_members").insert({ ...v, role, access });
      if (error) throw new Error(error.code === "23505" ? "This email is already on your team" : error.message);
    },
    onSuccess: () => { toast.success(member ? "Team member updated" : "Team member added"); qc.invalidateQueries({ queryKey: ["team"] }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{member ? "Edit team member" : "Add team member"}</DialogTitle><DialogDescription>Pick a role, then adjust exactly what this person can access.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const r = memberSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
          if (!r.success) { toast.error(r.error.issues[0]?.message ?? "Check the form"); return; }
          if (access.length === 0) { toast.error("Choose at least one section"); return; }
          save.mutate(r.data);
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={lbl} htmlFor="tm-name">Full name</label><input id="tm-name" name="full_name" defaultValue={member?.full_name ?? ""} required maxLength={80} className={input} /></div>
            <div><label className={lbl} htmlFor="tm-email">Email</label><input id="tm-email" name="email" type="email" defaultValue={member?.email ?? ""} required maxLength={160} readOnly={!!member} className={input + (member ? " opacity-60" : "")} /></div>
          </div>
          <div>
            <p className={lbl}>Role</p>
            <Select value={role} onValueChange={(v) => { setRole(v); setAccess(roleAccess(v)); }}>
              <SelectTrigger aria-label="Role" className="h-10 w-full rounded-[6px] bg-card"><SelectValue /></SelectTrigger>
              <SelectContent>{TEAM_ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <fieldset>
            <legend className={lbl}>Can access</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {SECTIONS.map(([id, label]) => (
                <label key={id} className="flex min-w-0 items-center gap-2 rounded-[6px] border border-border px-3 py-2 text-sm">
                  <Checkbox checked={access.includes(id)} onCheckedChange={(c) => setAccess(c === true ? [...access, id] : access.filter((x) => x !== id))} /><span className="truncate">{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit" disabled={save.isPending} className="w-full rounded-[6px]">{save.isPending ? "Saving…" : member ? "Save changes" : "Add member"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Security({ email }: { email: string }) {
  const m = useMutation({
    mutationFn: async (password: string) => { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; },
    onSuccess: () => toast.success("Password changed"),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <form className={card + " max-w-xl space-y-3"} onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const a = String(fd.get("password") ?? ""), b = String(fd.get("confirm") ?? "");
      if (a.length < 8) { toast.error("Use at least 8 characters"); return; }
      if (a !== b) { toast.error("The two passwords do not match"); return; }
      m.mutate(a, { onSuccess: () => form.reset() });
    }}>
      <h2 className="font-semibold">Security</h2>
      <p className="text-sm text-muted-foreground">Signed in as {email}</p>
      <div><label className={lbl} htmlFor="sec-pass">New password</label><input id="sec-pass" name="password" type="password" autoComplete="new-password" required minLength={8} className={input} /></div>
      <div><label className={lbl} htmlFor="sec-confirm">Confirm new password</label><input id="sec-confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} className={input} /></div>
      <Button type="submit" disabled={m.isPending} className="rounded-[6px]">{m.isPending ? "Saving…" : "Change password"}</Button>
    </form>
  );
}

function Verify({ status }: { status: string }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("submit_verification"); if (error) throw error; },
    onSuccess: () => { toast.success("Verification submitted"); qc.invalidateQueries({ queryKey: ["profile"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const steps = ["Business registration certificate", "Director's national ID or passport", "Proof of address (utility bill or bank statement)", "Settlement bank or mobile money account"];
  return (
    <div className={card + " max-w-3xl"}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Account verification</h2><StatusBadge status={status} /></div>
      <p className="mt-1 text-sm text-muted-foreground">Verification unlocks withdrawals, payouts, bill payments and card funding.</p>
      <ul className="mt-5 space-y-2">{steps.map((s) => <li key={s} className="flex items-center gap-2 rounded-[6px] bg-muted px-3 py-2.5 text-sm"><ShieldCheck className="h-4 w-4 text-primary" />{s}</li>)}</ul>
      {status === "unverified" && <button onClick={() => m.mutate()} disabled={m.isPending} className="mt-5 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground">Submit for review</button>}
      {status === "pending" && <p className="mt-5 text-sm text-primary">Your documents are under review. We'll notify you once approved.</p>}
      {status === "verified" && <p className="mt-5 text-sm text-success">You're verified. All services are unlocked.</p>}
    </div>
  );
}

export function DocsLink() {
  return <Link to="/docs" className="flex items-center justify-between rounded-[6px] px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary">API docs<ExternalLink className="h-3.5 w-3.5" /></Link>;
}
