# Security Specification & Payload-First Verification (`MyFirst Account`)

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and its subcollections (`transactions`, `categories`, `settings`, `trash`, `backups`) is readable and writable ONLY when `request.auth != null && request.auth.uid == userId`.
2. **Owner Field Integrity**: Every subcollection document contains an `ownerId` (or `uid` on profile) equal to `request.auth.uid` on `create`, and immutable on `update`.
3. **Document ID Hardening**: All path IDs (`userId`, `transactionId`, `categoryId`, `settingId`, `trashId`, `backupId`) must match `^[a-zA-Z0-9_-]+$` and be 1..128 characters.
4. **Strict Field Allowlisting & Sizes**: Every entity checks `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and enforces numeric/string length bounds matching `firebase-blueprint.json`.
5. **Default Deny**: Any path not explicitly matched is denied via `match /{document=**} { allow read, write: if false; }`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/uidA/transactions/tx1` -> Denied (`request.auth == null`).
2. **Cross-user get** by `uidB` reading `/users/uidA/transactions/tx1` -> Denied (`uid != userId`).
3. **Cross-user list** by `uidB` listing `/users/uidA/transactions` -> Denied (`resource.data.ownerId == request.auth.uid` and `uid == userId` both fail).
4. **Identity spoofing create** by `uidA` writing `/users/uidA/transactions/tx1` with `ownerId: "uidB"` -> Denied.
5. **Shadow field injection** by `uidA` creating a transaction with extra field `isAdmin: true` -> Denied (`keys().hasOnly(...)`).
6. **Oversized document ID poisoning** by `uidA` using 300-char ID or `/` chars -> Denied (`isValidId`).
7. **Oversized notes string** (501+ chars) in `TransactionDoc` -> Denied (`notes.size() <= 500`).
8. **Negative/zero transaction amount** (`amount: -10` or `0`) -> Denied (`amount > 0`).
9. **Invalid classification enum** (`type: "transfer"`) -> Denied.
10. **Immutable field mutation** (`update` modifying `ownerId` or `createdAt`) -> Denied (`affectedKeys().hasOnly(...)` & immutability check).
11. **Unbounded array poisoning** in `settings.ignoredDuplicateIds` (501+ items) -> Denied (`ignoredDuplicateIds.size() <= 500`).
12. **Arbitrary unknown collection access** (`/admins/me` or `/test/connection`) -> Denied by default-deny catch-all rule.
