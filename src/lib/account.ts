import { z } from "zod";
/** Dashboard sections an owner can open to a team member. */
export const SECTIONS = [
  ["overview", "Overview"], ["deposit", "Deposit"], ["withdraw", "Withdraw"], ["balance", "Balance"], ["transactions", "Transactions"], ["methods", "Payment methods"],
  ["utilities", "Utilities"], ["cards", "Virtual cards"], ["content", "Content"], ["links", "Payment links"], ["developer", "Developer"], ["settings", "Settings"],
] as const;

export const TEAM_ROLES = ["Admin", "Finance", "Developer", "Support", "Viewer"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

const ROLE_ACCESS: Record<TeamRole, string[]> = {
  Admin: SECTIONS.map(([id]) => id),
  Finance: ["overview", "deposit", "withdraw", "balance", "transactions"],
  Developer: ["overview", "transactions", "developer"],
  Support: ["overview", "transactions", "content", "links"],
  Viewer: ["overview", "transactions"],
};
/** Sections a role starts with; the owner can then tick or untick any of them. Unknown roles get nothing. */
export function roleAccess(role: string): string[] {
  return (TEAM_ROLES as readonly string[]).includes(role) ? [...ROLE_ACCESS[role as TeamRole]] : [];
}
export const sectionLabel = (id: string) => SECTIONS.find(([s]) => s === id)?.[1] ?? id;

export const WEBHOOK_EVENTS = [
  ["payin.successful", "Deposit received"], ["withdrawal.successful", "Withdrawal completed"], ["withdrawal.reversed", "Withdrawal reversed"],
  ["payout.successful", "Payout sent"], ["link.paid", "Payment link paid"], ["card.funded", "Card topped up"],
] as const;

/** Webhook addresses must be secure (https) and well formed. */
export function isWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" && u.hostname.includes(".") && url.trim().length <= 500;
  } catch { return false; }
}

export const DEV_VIEWS = [["keys", "API keys"], ["webhooks", "Webhooks"]] as const;
export const SETTINGS_VIEWS = [["profile", "Business profile"], ["team", "Team"], ["security", "Security"], ["verification", "Verification"]] as const;

/* ---------------- Business verification ---------------- */

export const VERIFICATION_STEPS = ["Business", "Owner", "Documents", "Review"] as const;
export const BUSINESS_TYPES = ["Sole proprietor", "Limited company", "Partnership", "Non-profit"] as const;
export const ID_TYPES = ["National ID", "Passport", "Driver's licence"] as const;
export const VERIFICATION_DOCS = [
  ["registration", "Business registration certificate"],
  ["identity", "Owner's ID or passport"],
  ["address", "Proof of address (utility bill or bank statement)"],
] as const;

const adult = (dob: string, today = new Date()) => {
  const d = new Date(dob + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return false;
  const limit = new Date(Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()));
  return d <= limit;
};
export const businessStep = z.object({
  legal_name: z.string().trim().min(2, "Enter the registered business name.").max(120),
  business_type: z.enum(BUSINESS_TYPES, "Choose the business type."),
  registration_number: z.string().trim().min(3, "Enter the business registration number.").max(40),
  address: z.string().trim().min(5, "Enter the business address.").max(200),
  city: z.string().trim().min(2, "Enter the city.").max(80),
});
export const ownerStep = z.object({
  owner_name: z.string().trim().min(2, "Enter the owner's full name.").max(120),
  owner_dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the owner's date of birth.").refine((d) => adult(d), "The owner must be at least 18 years old."),
  id_type: z.enum(ID_TYPES, "Choose the ID type."),
  id_number: z.string().trim().min(4, "Enter the ID number.").max(40),
});
export type VerificationDetails = Partial<Record<string, string>>;

/** What is still missing on one step (0 business, 1 owner, 2 documents); empty when the step is complete. */
export function verificationStepError(step: number, v: VerificationDetails): string {
  // An untouched field counts as empty, so the owner sees the step's own message for it.
  if (step === 0) return businessStep.safeParse({ legal_name: "", business_type: "", registration_number: "", address: "", city: "", ...v }).error?.issues[0]?.message ?? "";
  if (step === 1) return ownerStep.safeParse({ owner_name: "", owner_dob: "", id_type: "", id_number: "", ...v }).error?.issues[0]?.message ?? "";
  if (step === 2) {
    const missing = VERIFICATION_DOCS.find(([kind]) => !v[`doc_${kind}`]);
    return missing ? `Upload: ${missing[1]}.` : "";
  }
  return "";
}
/** The first step that still needs something, or 3 (Review) when everything is ready to submit. */
export function firstIncompleteStep(v: VerificationDetails): number {
  for (const step of [0, 1, 2]) if (verificationStepError(step, v)) return step;
  return 3;
}
