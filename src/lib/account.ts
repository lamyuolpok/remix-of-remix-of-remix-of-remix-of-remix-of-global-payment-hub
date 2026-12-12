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
