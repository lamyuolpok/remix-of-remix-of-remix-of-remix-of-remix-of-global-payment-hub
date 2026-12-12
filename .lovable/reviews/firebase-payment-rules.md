# Publish the Firebase payment rules

In your Firebase project, open **Firestore Database → Rules**, replace the current rules with the following, and click **Publish**.

These rules keep bank details private, stop users crediting their own wallets, and keep withdrawals and settlements pending for admin review. No money is moved by publishing them.

```text
rules_version = '2';
// Publish these rules in Firebase Console -> Firestore Database -> Rules.
// Only a future trusted admin backend may write financial ledger entries.
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function owns(field) { return signedIn() && resource.data[field] == request.auth.uid; }
    function creates(field) { return signedIn() && request.resource.data[field] == request.auth.uid; }
    function sameOwner(field) { return owns(field) && creates(field); }
    function pending(id) {
      return creates('user_id') && request.resource.data.id == id
        && request.resource.data.status == 'pending'
        && request.resource.data.created_at is string;
    }
    function mobileRequest(id) {
      return pending(id)
        && request.resource.data.keys().hasOnly(['id', 'user_id', 'country', 'provider', 'currency', 'amount', 'phone', 'status', 'created_at'])
        && request.resource.data.amount is string
        && request.resource.data.amount.matches('^[0-9]{1,18}([.][0-9]{1,4})?$')
        && request.resource.data.phone is string
        && request.resource.data.phone.matches('^[0-9]{8,15}$')
        && request.resource.data.currency.matches('^[A-Z]{3}$')
        && request.resource.data.country.matches('^[A-Z]{3}$');
    }
    function bankWithdrawal(id) {
      return pending(id)
        && request.resource.data.keys().hasOnly(['id', 'user_id', 'method', 'settlement_id', 'bank', 'account', 'country', 'currency', 'amount', 'status', 'created_at'])
        && request.resource.data.method == 'bank'
        && request.resource.data.amount is string
        && request.resource.data.amount.matches('^[0-9]{1,18}([.][0-9]{1,2})?$')
        && request.resource.data.currency.matches('^[A-Z]{3}$')
        && request.resource.data.settlement_id is string
        && get(/databases/$(database)/documents/settlement_requests/$(request.resource.data.settlement_id)).data.user_id == request.auth.uid;
    }
    function verified() {
      return signedIn() && get(/databases/$(database)/documents/profiles/$(request.auth.uid)).data.verification_status == 'verified';
    }
    match /profiles/{uid} {
      allow read: if true;
      allow create: if signedIn() && uid == request.auth.uid
        && request.resource.data.id == uid && request.resource.data.verification_status == 'unverified';
      allow update: if signedIn() && uid == request.auth.uid
        && request.resource.data.id == uid
        && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['id', 'phone'])
        && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['verification_status'])
          || (resource.data.verification_status == 'unverified' && request.resource.data.verification_status == 'pending'));
    }
    function unverifiedProfile() {
      return signedIn() && get(/databases/$(database)/documents/profiles/$(request.auth.uid)).data.verification_status == 'unverified';
    }
    // Verification answers and documents: private to the business, locked once submitted for review.
    match /verification_requests/{uid} {
      allow read: if signedIn() && uid == request.auth.uid;
      allow create, update: if signedIn() && uid == request.auth.uid
        && request.resource.data.user_id == uid
        && request.resource.data.status in ['draft', 'submitted']
        && unverifiedProfile();
      allow delete: if false;
    }
    match /verification_files/{id} {
      allow read: if owns('user_id');
      allow create, update: if creates('user_id')
        && request.resource.data.kind in ['registration', 'identity', 'address']
        && id == request.auth.uid + '_' + request.resource.data.kind
        && unverifiedProfile();
      allow delete: if false;
    }
    match /deposit_requests/{id} {
      allow get: if signedIn() && (!exists(/databases/$(database)/documents/deposit_requests/$(id)) || owns('user_id'));
      allow list: if owns('user_id');
      allow create: if mobileRequest(id);
      allow update, delete: if false;
    }
    match /withdrawal_requests/{id} {
      allow get: if signedIn() && (!exists(/databases/$(database)/documents/withdrawal_requests/$(id)) || owns('user_id'));
      allow list: if owns('user_id');
      allow create: if (mobileRequest(id) || bankWithdrawal(id)) && verified();
      allow update, delete: if false;
    }
    match /settlement_requests/{id} {
      allow get: if signedIn() && (!exists(/databases/$(database)/documents/settlement_requests/$(id)) || owns('user_id'));
      allow list: if owns('user_id');
      allow create: if pending(id)
        && request.resource.data.keys().hasOnly(['id', 'user_id', 'account_type', 'holder', 'account', 'bank', 'swift', 'branch', 'branch_address', 'sort_code', 'country', 'currency', 'status', 'created_at'])
        && request.resource.data.account_type in ['local', 'cross-border']
        && request.resource.data.holder is string && request.resource.data.holder.size() >= 2
        && request.resource.data.account is string && request.resource.data.account.size() >= 4
        && request.resource.data.bank is string && request.resource.data.bank.size() >= 2
        && request.resource.data.swift.matches('^[A-Za-z]{6}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$')
        && request.resource.data.branch is string && request.resource.data.branch.size() >= 1
        && request.resource.data.branch_address is string && request.resource.data.branch_address.size() >= 3
        && request.resource.data.sort_code is string
        && request.resource.data.country is string && request.resource.data.country.size() >= 2
        && request.resource.data.currency.matches('^[A-Z]{3}$')
        && (request.resource.data.account_type != 'cross-border' || request.resource.data.currency in ['USD', 'EUR', 'GBP']);
      allow update, delete: if false;
    }
    match /transactions/{id} {
      allow read: if owns('user_id');
      allow create, update, delete: if false;
    }
    match /card_transfers/{id} {
      allow read: if owns('user_id');
      allow create, update, delete: if false;
    }
    match /payment_links/{id} {
      allow read: if true;
      allow create: if creates('user_id');
      allow update: if sameOwner('user_id');
      allow delete: if owns('user_id');
    }
    match /content_items/{id} {
      allow read: if true;
      allow create: if creates('user_id');
      allow update: if sameOwner('user_id');
      allow delete: if owns('user_id');
    }
    match /files/{id} {
      allow read: if true;
      allow create: if creates('user_id');
      allow update: if sameOwner('user_id');
      allow delete: if owns('user_id');
    }
    match /team_members/{id} {
      allow read, delete: if owns('owner_id');
      allow update: if sameOwner('owner_id');
      allow create: if creates('owner_id');
    }
    // Explicit nonfinancial collections; never a wildcard owner write grant.
    match /{table}/{id} {
      allow read, delete: if table in ['wallets', 'virtual_cards', 'bills', 'airtime_prices', 'api_keys', 'webhook_endpoints'] && owns('user_id');
      allow update: if table in ['wallets', 'virtual_cards', 'bills', 'airtime_prices', 'api_keys', 'webhook_endpoints'] && sameOwner('user_id');
      allow create: if table in ['wallets', 'virtual_cards', 'bills', 'airtime_prices', 'api_keys', 'webhook_endpoints'] && creates('user_id');
    }
  }
}
```
