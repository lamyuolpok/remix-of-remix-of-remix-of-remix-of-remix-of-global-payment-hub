import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Copy, ExternalLink, Folder, FileText, FolderPlus, Upload, Link2, Trash2, Plus, Smartphone, Landmark, CreditCard, Wallet, Check, Image as ImageIcon, Film, Music } from "lucide-react";
import { supabase } from "@/lib/db";
import { ALL_METHODS, CURRENCIES, fmt, methodType } from "@/lib/payments";
import { TableSkeleton, TilesSkeleton } from "@/components/skeletons";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

const card = "rounded-[8px] bg-card p-5";
const input = "w-full rounded-[6px] border border-input bg-card px-3 py-2.5 text-sm outline-hidden focus:ring-2 focus:ring-ring";
const ICON = { mobile: Smartphone, bank: Landmark, card: CreditCard, other: Wallet };

type Item = { id: string; parent_id: string | null; kind: string; name: string; storage_path: string | null; mime: string | null; size: number | null; created_at: string };
type PLink = { id: string; title: string; description: string | null; amount: number; currency: string; methods: string[]; slug: string; active: boolean; content_id: string | null; created_at: string };

const payUrl = (slug: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/pay/${slug}`;
const size = (n: number | null) => n == null ? "" : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;

const fileIcon = (m: string | null) => m?.startsWith("image/") ? ImageIcon : m?.startsWith("video/") ? Film : m?.startsWith("audio/") ? Music : FileText;
const fileType = (m: string | null) => m?.startsWith("image/") ? "Image" : m?.startsWith("video/") ? "Video" : m?.startsWith("audio/") ? "Audio" : m === "application/pdf" ? "PDF" : m ? "Document" : "File";
const ext = (name: string) => { const i = name.lastIndexOf("."); return i > 0 ? name.slice(i).toLowerCase() : "—"; };

function useLinks() {
  return useQuery({ queryKey: ["links"], queryFn: async () => { const { data, error } = await supabase.from("payment_links").select("*").order("created_at", { ascending: false }); if (error) throw error; return (data ?? []) as PLink[]; } });
}

function CopyBtn({ slug }: { slug: string }) {
  return <button type="button" onClick={() => { navigator.clipboard.writeText(payUrl(slug)); toast.success("Link copied"); }} className="rounded-full bg-secondary p-2 text-secondary-foreground" aria-label="Copy link"><Copy className="h-3.5 w-3.5" /></button>;
}

/** Create a payment link: title, info, amount, currency and accepted methods; optionally attached to content. */
export function LinkDialog({ open, onClose, content }: { open: boolean; onClose: () => void; content?: { id: string; name: string } | null }) {
  const qc = useQueryClient();
  const [currency, setCurrency] = useState(CURRENCIES[0] ?? "USD");
  const [methods, setMethods] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: async (v: { title: string; description: string | null; amount: number }) => {
      const { error } = await supabase.from("payment_links").insert({ ...v, currency, methods, content_id: content?.id ?? null }); if (error) throw error;
    },
    onSuccess: () => { toast.success("Payment link created"); qc.invalidateQueries({ queryKey: ["links"] }); setMethods([]); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = (m: string) => setMethods((s) => s.includes(m) ? s.filter((x) => x !== m) : [...s, m]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{content ? `Sell "${content.name}"` : "Create payment link"}</DialogTitle><DialogDescription>{content ? "Buyers pay this link to unlock and download it." : "Share the link and get paid on a beautiful checkout page."}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const title = String(f.get("title") ?? "").trim(); const amount = Number(f.get("amount"));
          if (title.length < 2 || !(amount > 0) || amount > 10_000_000) { toast.error("Enter a title and a valid amount"); return; }
          create.mutate({ title, amount, description: String(f.get("description") ?? "").trim().slice(0, 500) || null });
        }}>
          <label className="block text-sm">Title<input name="title" required defaultValue={content?.name ?? ""} maxLength={80} placeholder="e.g. Consultation fee" className={input + " mt-1"} /></label>
          <label className="block text-sm">Information for the buyer<textarea name="description" rows={3} maxLength={500} placeholder="What they get, delivery, terms…" className={input + " mt-1"} /></label>
          <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
            <label className="text-sm">Amount<input name="amount" type="number" step="0.01" min="0.01" required className={input + " mt-1"} /></label>
            <div className="text-sm">Currency
              <Select value={currency} onValueChange={setCurrency}><SelectTrigger className="mt-1 h-[42px]"><SelectValue /></SelectTrigger><SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-sm"><span>Payment methods to accept</span>
              <button type="button" className="text-xs text-primary" onClick={() => setMethods(methods.length === ALL_METHODS.length ? [] : ALL_METHODS)}>{methods.length === ALL_METHODS.length ? "Clear" : "Select all"}</button></div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ALL_METHODS.map((m) => { const I = ICON[methodType(m)]; const on = methods.includes(m); return (
                <button type="button" key={m} onClick={() => toggle(m)} aria-pressed={on} className={`relative flex items-center gap-2 rounded-[6px] border p-2.5 text-left text-xs font-medium ${on ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}>
                  <I className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">{m}</span>{on && <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-primary" />}
                </button>); })}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{methods.length ? `${methods.length} selected` : "None selected — buyers can use every method."}</p>
          </div>
          <Button className="w-full" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create link"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinkRows({ links, items, loading = false }: { links: PLink[]; items?: Item[]; loading?: boolean }) {
  const qc = useQueryClient();
  const [openId, setOpenId] = useState("");
  const toggle = useMutation({
    mutationFn: async (l: PLink) => { const { error } = await supabase.from("payment_links").update({ active: !l.active }).eq("id", l.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["links"] }), onError: (e: Error) => toast.error(e.message),
  });
  if (loading) return <TableSkeleton rows={3} />;
  if (!links.length) return <p className="py-8 text-center text-sm text-muted-foreground">No payment links yet.</p>;
  const selected = links.find((l) => l.id === openId);
  const unlocks = (l: PLink) => l.content_id && items ? (items.find((i) => i.id === l.content_id)?.name ?? "Content") : "";
  const state = (l: PLink) => <span className={`inline-flex whitespace-nowrap rounded-[6px] px-2 py-1 text-xs font-medium ${l.active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}>{l.active ? "Active" : "Off"}</span>;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr><th className="px-2 py-3">Price</th><th className="px-2">ID</th><th className="px-2">{items ? "Content" : "Title"}</th><th className="px-2">Date</th><th className="px-2">Status</th><th className="relative w-10"><span className="sr-only">Details</span></th></tr>
          </thead>
          <tbody>
            {links.map((l) => (
              <tr key={l.id} onClick={() => setOpenId(l.id)} className="cursor-pointer border-t border-border transition-colors hover:bg-muted/70">
                <td className="whitespace-nowrap px-2 py-3 font-medium">{fmt(Number(l.amount), l.currency)}</td>
                <td className="px-2 font-mono text-xs"><Button variant="link" size="sm" className="h-auto max-w-40 justify-start truncate p-0 font-mono text-xs" aria-label={`View link ${l.slug}`} onClick={(e) => { e.stopPropagation(); setOpenId(l.id); }}>{l.slug}</Button></td>
                <td className="max-w-48 truncate px-2">{unlocks(l) || l.title}</td>
                <td className="whitespace-nowrap px-2 text-xs text-muted-foreground">{new Date(l.created_at).toLocaleDateString()}</td>
                <td className="px-2">{state(l)}</td>
                <td><ArrowRight className="h-4 w-4 text-muted-foreground" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={!!selected} onOpenChange={(o) => { if (!o) setOpenId(""); }}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] overflow-y-auto rounded-[8px] sm:rounded-[8px]">
          <DialogHeader><DialogTitle>Payment link details</DialogTitle><DialogDescription>Share this link to get paid</DialogDescription></DialogHeader>
          {selected && <>
            <div className="flex items-center justify-between gap-3 border-b border-border pb-4"><p className="text-2xl font-semibold">{fmt(Number(selected.amount), selected.currency)}</p>{state(selected)}</div>
            <dl className="space-y-4 text-sm">
              {([["ID", selected.slug], ["Title", selected.title], ["Link", payUrl(selected.slug)], ["Information", selected.description ?? "—"], ["Methods", selected.methods.length ? selected.methods.join(", ") : "All methods"], ...(unlocks(selected) ? [["Unlocks", unlocks(selected)]] : []), ["Date", new Date(selected.created_at).toLocaleString()], ["Currency", selected.currency]] as [string, string][]).map(([label, value]) => <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="rounded-[6px]" onClick={() => { void navigator.clipboard.writeText(payUrl(selected.slug)); toast.success("Link copied"); }}><Copy className="size-3.5" />Copy link</Button>
              <Button asChild variant="outline" className="rounded-[6px]"><a href={`/pay/${selected.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="size-3.5" />Open page</a></Button>
              <Button variant="outline" className="rounded-[6px]" disabled={toggle.isPending} onClick={() => toggle.mutate(selected)}>{selected.active ? "Turn off" : "Turn on"}</Button>
            </div>
          </>}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PaymentLinks() {
  const links = useLinks();
  const [open, setOpen] = useState(false);
  const list = (links.data ?? []).filter((l) => !l.content_id);
  return (
    <div className="space-y-4">
      <div className={card + " flex flex-wrap items-center justify-between gap-3"}>
        <div><h2 className="font-semibold">Payment links</h2><p className="text-sm text-muted-foreground">Create a link, share it, and customers pay on your own checkout page.</p></div>
        <Button onClick={() => setOpen(true)}><Plus />Create payment link</Button>
      </div>
      <div className={card}><LinkRows links={list} loading={links.isPending} /></div>
      <LinkDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

export function ContentLibrary({ folder }: { folder?: string | undefined }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [sell, setSell] = useState<{ id: string; name: string } | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const [uploading, setUploading] = useState(0);
  const items = useQuery({ queryKey: ["content"], queryFn: async () => { const { data, error } = await supabase.from("content_items").select("*").order("kind", { ascending: false }).order("name"); if (error) throw error; return (data ?? []) as Item[]; } });
  const links = useLinks();
  const all = items.data ?? [];
  const here = all.filter((i) => (i.parent_id ?? undefined) === folder);
  const crumbs: Item[] = [];
  for (let c = all.find((i) => i.id === folder); c; c = all.find((i) => i.id === c!.parent_id)) crumbs.unshift(c);
  const refresh = () => qc.invalidateQueries({ queryKey: ["content"] });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const { data: u } = await supabase.auth.getUser(); if (!u.user) return;
    setUploading(files.length);
    for (const f of Array.from(files)) {
      if (f.size > 50e6) { toast.error(`${f.name} is larger than 50 MB`); continue; }
      const path = `${u.user.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]/g, "_")}`;
      const up = await supabase.storage.from("content").upload(path, f, { contentType: f.type || "application/octet-stream" });
      if (up.error) { toast.error(up.error.message); continue; }
      const { error } = await supabase.from("content_items").insert({ kind: "file", name: f.name, parent_id: folder ?? null, storage_path: path, mime: f.type || null, size: f.size });
      if (error) toast.error(error.message);
    }
    setUploading(0); if (fileRef.current) fileRef.current.value = ""; refresh(); toast.success("Upload finished");
  }
  const del = useMutation({
    mutationFn: async (it: Item) => {
      const paths: string[] = []; const walk = (id: string) => all.filter((i) => i.parent_id === id).forEach((i) => (i.storage_path && paths.push(i.storage_path), walk(i.id)));
      if (it.storage_path) paths.push(it.storage_path); walk(it.id);
      if (paths.length) await supabase.storage.from("content").remove(paths);
      const { error } = await supabase.from("content_items").delete().eq("id", it.id); if (error) throw error;
    },
    onSuccess: () => { refresh(); qc.invalidateQueries({ queryKey: ["links"] }); toast.success("Removed"); }, onError: (e: Error) => toast.error(e.message),
  });
  const create = useMutation({
    mutationFn: async (name: string) => { const { error } = await supabase.from("content_items").insert({ kind: "folder", name, parent_id: folder ?? null }); if (error) throw error; },
    onSuccess: () => { refresh(); setNewFolder(false); }, onError: (e: Error) => toast.error(e.message),
  });
  const contentLinks = (links.data ?? []).filter((l) => l.content_id);

  const folders = here.filter((i) => i.kind === "folder");
  const files = here.filter((i) => i.kind !== "folder");
  const allFiles = all.filter((i) => i.kind !== "folder");
  const used = allFiles.reduce((s, i) => s + (i.size ?? 0), 0);
  const stats: [string, string, string][] = [
    ["Files uploaded", String(allFiles.length), "files"],
    ["Storage used", used > 1e9 ? (used / 1e9).toFixed(1) : String(Math.round(used / 1e6)), used > 1e9 ? "GB" : "MB"],
    ["Items for sale", String(contentLinks.length), "links"],
  ];
  const actions = (it: Item, on = false) => { const sold = contentLinks.find((l) => l.content_id === it.id); return (
    <div className="flex items-center gap-1.5">
      {sold ? <><span className={`rounded-full px-2 py-1 text-xs font-semibold ${on ? "bg-primary-foreground/20" : "bg-primary/10 text-primary"}`}>{fmt(Number(sold.amount), sold.currency)}</span><CopyBtn slug={sold.slug} /></>
        : <Button size="sm" variant={on ? "secondary" : "outline"} onClick={() => setSell({ id: it.id, name: it.name })}><Link2 />Sell with link</Button>}
      <button type="button" onClick={() => confirm(`Remove ${it.name}?`) && del.mutate(it)} className={`ml-auto rounded-full p-2 ${on ? "hover:bg-primary-foreground/15" : "text-destructive hover:bg-destructive/10"}`} aria-label={`Remove ${it.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
    </div>); };

  return (
    <div className="space-y-4">
      <div className={card + " flex flex-wrap items-center justify-between gap-3"}>
        <nav className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          <Link to="/dashboard" search={{ tab: "content" }} className="font-semibold hover:text-primary">My content</Link>
          {crumbs.map((c) => <span key={c.id} className="flex items-center gap-1"><span className="text-muted-foreground">/</span><Link to="/dashboard" search={{ tab: "content", folder: c.id }} className="hover:text-primary">{c.name}</Link></span>)}
        </nav>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setNewFolder(true)}><FolderPlus />New folder</Button>
          <Button onClick={() => fileRef.current?.click()} disabled={uploading > 0}><Upload />{uploading ? `Uploading ${uploading}…` : "Upload files"}</Button>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 space-y-6">
          {items.isLoading ? <TilesSkeleton /> : here.length === 0 ? <p className={card + " py-10 text-center text-sm text-muted-foreground"}>This folder is empty. Upload videos, music, images, documents or create a folder.</p> : <>
            {folders.length > 0 && (
              <section>
                <h2 className="font-semibold">Folders</h2>
                <ul className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {folders.map((it, n) => { const on = n === 0; return (
                    <li key={it.id} className="min-w-0">
                      <div className={`h-3.5 w-2/5 rounded-t-[12px] ${on ? "bg-primary" : "bg-card"}`} />
                      <div className={`flex min-h-40 flex-col justify-between rounded-[14px] rounded-tl-none p-4 shadow-soft ${on ? "bg-primary text-primary-foreground" : "bg-card"}`}>
                        <Link to="/dashboard" search={{ tab: "content", folder: it.id }} className="block min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">{all.filter((i) => i.parent_id === it.id).length} items</p>
                          <Folder className="mt-2 h-6 w-6 opacity-80" />
                          <p className="mt-4 text-[10px] font-semibold uppercase tracking-widest opacity-60">Folder</p>
                          <p className="truncate font-semibold">{it.name}</p>
                        </Link>
                        <div className="mt-3">{actions(it, on)}</div>
                      </div>
                    </li>); })}
                </ul>
              </section>
            )}
            {files.length > 0 && (
              <section>
                <h2 className="font-semibold">Files</h2>
                <ul className="mt-3 space-y-1">
                  {files.map((it) => { const I = fileIcon(it.mime); return (
                    <li key={it.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm transition hover:bg-card hover:shadow-soft md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6.5rem_4rem_auto]">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-primary"><I className="h-4 w-4" /></span>
                        <div className="min-w-0"><p className="truncate font-medium">{it.name}</p><p className="truncate text-xs text-muted-foreground md:hidden">{fileType(it.mime)} · {size(it.size)}</p></div>
                      </div>
                      <span className="hidden truncate text-muted-foreground md:block">{fileType(it.mime)} · {size(it.size)}</span>
                      <span className="hidden text-muted-foreground md:block">{new Date(it.created_at).toLocaleDateString("en-GB").replace(/\//g, ".")}</span>
                      <span className="hidden truncate text-muted-foreground md:block">{ext(it.name)}</span>
                      {actions(it)}
                    </li>); })}
                </ul>
              </section>
            )}
          </>}
        </div>
        <aside className="min-w-0">
          <h2 className="font-semibold">Statistic</h2>
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 xl:grid-cols-1">
            {stats.map(([label, value, unit]) => (
              <li key={label} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-[14px] bg-secondary p-3.5">
                <span className="text-sm font-semibold leading-tight">{label}</span>
                <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-primary/20 border-t-primary border-r-primary text-sm font-semibold">{value}</span>
                <span className="w-10 text-xs text-muted-foreground">{unit}</span>
              </li>))}
          </ul>
        </aside>
      </div>
      <div className={card}><h2 className="font-semibold">Content payment links</h2><div className="mt-2"><LinkRows links={contentLinks} items={all} loading={links.isPending} /></div></div>
      <LinkDialog open={!!sell} onClose={() => setSell(null)} content={sell} />
      <Dialog open={newFolder} onOpenChange={setNewFolder}>
        <DialogContent><DialogHeader><DialogTitle>New folder</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const n = String(new FormData(e.currentTarget).get("name") ?? "").trim(); if (n) create.mutate(n.slice(0, 80)); }}>
            <input name="name" autoFocus required placeholder="Folder name" className={input} /><Button className="w-full">Create folder</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
