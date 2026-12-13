# Payment integration
- Real-card lists and details are sourced from owner-scoped Whop responses; Firestore virtual_cards only stores optional display designs. Why: a failed design save must not hide an issued card or create fake credentials.
- Issue-card request keys stay stable for unchanged retries and are included in the Whop card name before the ownership suffix. Why: uncertain issuance must recover the original card before checking its now-reserved funds.
- Keep real card credentials only in transient reveal state, mask them by default and hide on tab changes or after one minute. Why: no provider credentials belong in stored card designs.
- pawaPay calls run only through authenticated server functions and server-only helpers, with Firebase ID tokens verified on the server. Why: browser users cannot access connector credentials.
- Persist immutable deposit requests before initiating with pawaPay, retry with the same UUIDv4, and check status plus matching request fields and ownership. Why: accepted requests and uncertain responses are not completed payments.
- Keep payment requests outside transactions; financial ledger writes require a future trusted admin backend. Why: requests and client-supplied statuses must never create spendable money.
- Only offer an operation's providers from the account's active configuration. Why: the global provider catalog does not prove account access.
- Bank withdrawals reference a settlement_requests record the caller owns and copy its currency; rules in firestore.rules and validateBankWithdrawal must change together. Why: money may only be requested to the owner's own saved account.
