# Payment integration
- pawaPay calls run only through authenticated server functions and server-only helpers, with Firebase ID tokens verified on the server. Why: browser users cannot access connector credentials.
- Persist immutable deposit requests before initiating with pawaPay, retry with the same UUIDv4, and check status plus matching request fields and ownership. Why: accepted requests and uncertain responses are not completed payments.
- Keep payment requests outside transactions; financial ledger writes require a future trusted admin backend. Why: requests and client-supplied statuses must never create spendable money.
- Only offer an operation's providers from the account's active configuration. Why: the global provider catalog does not prove account access.
- Bank withdrawals reference a settlement_requests record the caller owns and copy its currency; rules in firestore.rules and validateBankWithdrawal must change together. Why: money may only be requested to the owner's own saved account.
