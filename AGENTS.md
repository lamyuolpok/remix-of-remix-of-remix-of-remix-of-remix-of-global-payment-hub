<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Payout/withdraw gating is enforced by RLS on public.transactions (insert only payin unless profile verified); UI check uses canMoveMoneyOut in src/lib/payments.ts. Why: server must enforce, UI only hides.
- Users cannot change profiles.verification_status (column-level grants); they move to 'pending' only via submit_verification(). Why: prevent self-verification.
- Dashboard is one route with ?tab= sections. Why: compact single dashboard.

- Dashboard uses a full-width shell with a sticky desktop sidebar and shared wallet action links; keep wallet actions on the existing tab/action navigation so verification checks remain centralized.

- Transaction tables share a record-details dialog and read only the selected transaction fields; this keeps details consistent across overview and history without extra requests.

- The Turnstile check (src/components/turnstile.tsx, src/lib/turnstile.functions.ts, secret TURNSTILE_SECRET_KEY) is not mounted on the auth page; re-add it by verifying the token server-side before calling auth. Why: the owner removed it until the widget hostnames are allowed in Cloudflare; the secret must stay server-side.
- Phone numbers are normalised with toE164 in src/lib/phone.ts and saved to profiles.phone by the handle_new_user trigger. Why: one stored format, and users cannot edit the column directly.
- Wallet balances come from useBalances (opened rows in public.wallets + transaction currencies, via walletBalances in src/lib/payments.ts); transaction filters and CSV export use filterTransactions/transactionsCsv there, with filter state in the dashboard URL search. Why: one balance and filter rule for every screen, covered by tests.
- Deposit and Withdraw are their own dashboard tabs (?tab=deposit, ?tab=withdraw); old balance action links resolve to them in Dashboard. Why: one page per money action, old links keep working.
- A transaction's status is set by the set_transaction_status database trigger (clients cannot choose it); settlement() in src/lib/payments.ts mirrors it for the timing text, so change the method lists in both. Why: status must be enforced server-side.
- Deposit/withdraw forms never ask for a full card number, only cardholder name and last 4 digits. Why: card data must not be stored in transactions.counterparty.
- Utilities has sub-pages via ?view= (overview/airtime/create/history); price lists (all utility types, column utility_type) live in public.airtime_prices and override STANDARD_PRICES via mergePriceList; provider catalogue is UTILITIES/utilitiesFor in src/lib/payments.ts; business-made bills live in public.bills; bill payments are payout transactions with method "<Type>: <Provider>". Why: payouts stay gated by the existing RLS and history filters on that prefix.
- Virtual cards has sub-views via ?view= (overview/list/details/edit, card id in ?card=); card look is template/color/bg_image/logo_url on virtual_cards, resolved by cardBackground in src/lib/cards.ts; uploads go to the private card-designs bucket under <user id>/ and are saved as long-lived signed URLs; card transactions link via transactions.card_id. Why: public buckets are blocked in this workspace.
- Card previews share stored holder, masked number, currency, status, issue date and limit across details and design editing; never invent payment-network credentials or expiry/security codes. Why: sandbox records are not provider-issued payment credentials.
- Internal card funding uses immutable card_transfers via transfer_card_funds; the database validates ownership, verification, frozen status and funds under a per-user lock, and fundedWallets/cardFunds mirror its ledger arithmetic. Why: top ups and pull outs must conserve funds without counting internal transfers as external payments or card purchases.
- Utility categories and provider tiles open the shared prices view scoped by ucountry/utype/uprovider; browsing is public to signed-in account holders while payments retain verification gating. Why: every utility reuses the same standard/custom price rules without disabling price-list navigation.
- Developer and Settings have sub-views via ?view= (keys/webhooks; profile/team/security/verification) in src/components/account.tsx, with rules in src/lib/account.ts; API docs are the public /docs route. Why: same sub-page pattern as Utilities and Cards.
- API keys live in public.api_keys and are made or rotated only by issue_api_key(); the secret is stored hashed and returned once. Why: a stored plaintext secret could leak.
- public.team_members is the owner's list of invited people with role and allowed sections; it grants no data access yet. When it does, enforce it in database policies through a security definer helper, never in the UI alone. Why: access must be checked server-side.
- Money-out forms stay open to everyone; MoveMoney asks for verification on submit and the transactions policy still enforces it. No "sandbox" wording anywhere. Why: owner wants a live product where only some services need verification.
- Profiles come from the on_auth_user_created trigger (handle_new_user); a remix drops it, so re-create and backfill. Why: sign-up business name must show.

- Data and sign-in go through src/lib/db.ts (Firebase Auth + Firestore behind a Supabase-shaped client); pure record rules live in src/lib/db-rules.ts and access rules in firestore.rules, which the owner publishes in the Firebase console. Why: owner's Firebase project is the only backend; keep screens on one client API.
