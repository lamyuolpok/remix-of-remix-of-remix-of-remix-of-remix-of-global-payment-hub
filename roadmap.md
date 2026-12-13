# Developer, team and settings
- [x] Developer: pre-created API key with confirmed rotate, webhooks, API docs page.
- [x] Settings: business profile with logo, team with roles and access, security, verification.
- [x] Sidebar account box, "Welcome back" header, sandbox wording removed, withdraw asks for verification on submit.
- [ ] Team members signing in to the business account with their allowed sections (waits on owner go-ahead).
- [ ] Live API and webhook deliveries (waits on a connected payment provider).

# Card funding
- [x] Add card-details Top up and Pull out to balance dialogs.
- [x] Keep card and wallet balances synchronized with secure transfers.
- [x] Test transfers and verify card details on desktop and phone.

# Utility price lists
- [x] Make every utility and provider open its own price list without verification blocking browsing.
- [x] Keep price creation and customization scoped to the selected utility and provider.
- [x] Verify utility navigation and custom prices on desktop and phone.

# Dashboard layout
- [x] Make the dashboard fill device edges and reduce holder curves.
- [x] Add Balance, Pay-ins, Payouts and Cards overview summaries with page buttons.
- [x] Add Deposit and Withdraw buttons to wallet holders, keeping verification checks.
- [x] Verify signed-in navigation and desktop/mobile layout.

# Overview refinement
- [x] Remove summary footer buttons; widen the classic wallet and compact the other summaries.
- [x] Add a customer summary and slightly rounded transaction section.
- [x] Show transaction price, ID, customer, date and status with clickable details.
- [x] Verify populated transaction details and desktop/mobile layout.

# Sign-in page
- [x] Full-screen layout with a curved graphic box.
- [x] Sign-up phone field with flag images, country code and country search.
- [x] Cloudflare Turnstile check on sign-in and sign-up.
- [x] Owner published the updated Firebase payment rules.

# pawaPay deposits, withdrawals and settlements
- [x] Review all pawaPay documentation and account-enabled countries/providers.
- [x] Connect production pawaPay securely and check configuration without moving money.
- [x] Integrate mobile deposits with confirmed provider status, never client-created credit.
- [x] Save manual mobile withdrawal requests and Settlement bank details for future admin review.
- [x] Restrict balance currency choices to enabled currencies plus USD/EUR/GBP.
- [x] Test safeguards and dashboard screens; owner publishes updated Firebase rules.
- [x] Resume and finish the remixed payment screens, safety tests and signed-in verification.
- [x] Restore pawaPay in the latest remixed workspace and verify the linked connection.

## Verification, detail pages and payment page (Dec 12)
- [ ] Step-by-step business verification
- [ ] Transaction details open as a page, not a floating window
- [ ] Payment page redesigned like the sign-in page, Stripe-style, for links and content
- [ ] Loading skeletons
- [ ] Meta-style verified badge for verified businesses

## Real Whop card issuing and display
- [x] Load cards directly from Whop, including cards with no saved design record.
- [x] Issue with a stable request reference and open the actual issued card.
- [x] Blue reference-style card with on-card reveal and limit/balance below.
- [x] Test issuing safeguards and signed-in screens without spending real money.
- [ ] Confirm a successful live issuance and live credential reveal (requires a verified business and the owner's authorized live issuance; a zero-limit card needs no funds).

## Zero-balance issuing and payment method selection
- [x] Allow verified businesses to issue a zero-limit card with zero balance.
- [x] Add real Whop card and supported wallet deposits.
- [x] Offer Whop and pawaPay choices on payment links filtered by accepted currency.
- [x] Test method filtering, zero issuing and signed-in/payment screens without charging money.
- [ ] Confirm successful live Whop deposits, mobile-money link payments and device wallet payments (requires an authorized real charge and a supported wallet device).
