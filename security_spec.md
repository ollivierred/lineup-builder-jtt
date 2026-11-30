# Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation**: A user can only read, create, update, or delete their own `/users/{userId}` workspace document and `/users/{userId}/teams/{teamId}` documents when `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate**: Every single-document operation (`get`, `create`, `update`, `delete`) on `/users/{userId}/teams/{teamId}` verifies the parent workspace `/users/{userId}` exists and has `ownerId == request.auth.uid`.
3. **Secure List Queries**: `allow list` on `/users/{userId}/teams/{teamId}` explicitly checks `resource.data.ownerId == request.auth.uid` without calling `get()` or `exists()`.
4. **Strict Key Allowlists & No Shadow Fields**: Both `create` (`hasAll` + `hasOnly`) and `update` (`affectedKeys().hasOnly(...)`) reject any unapproved or ghost fields.
5. **Immutable Identity & Temporal Integrity**: `ownerId`, `id`, and `createdAt` cannot be modified after creation. `createdAt` (on create) and `updatedAt` (on create and update) must strictly equal `request.time`.
6. **Path Variable & Volumetric Bounds**: All document IDs (`userId`, `teamId`, `activeTeamId`) must match `^[a-zA-Z0-9_\-]+$` with length `1..128`. Every string field has a strict `.size()` ceiling, and every array (`players <= 100`, `courts <= 30`, `history <= 200`) is bounded with first-element type validation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Reading `/users/uid_alice` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating `/users/uid_alice` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: Authenticated user `uid_bob` reading `/users/uid_alice/teams/team_1` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: `uid_alice` creating `/users/uid_alice/teams/team_1` with `ownerId: "uid_bob"` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Creating or updating `/users/uid_alice` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Client-Forged Timestamp**: Creating `/users/uid_alice` with `createdAt: Timestamp.fromDate(new Date(0))` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immutable Field Tampering**: Updating `/users/uid_alice/teams/team_1` to alter `createdAt`, `ownerId`, or `id` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating `/users/uid_alice/teams/bad id with spaces!` or a 200-character ID -> `PERMISSION_DENIED`.
9. **Orphaned Subcollection Write**: Creating `/users/uid_alice/teams/team_1` before `/users/uid_alice` workspace doc exists -> `PERMISSION_DENIED`.
10. **Value Poisoning (Type/Size Overflow)**: Updating `name` on a team with a 500-character string or non-string number -> `PERMISSION_DENIED`.
11. **Array Exhaustion / Invalid Element Type**: Updating `players` with 101 items or `[123]` (non-map element) -> `PERMISSION_DENIED`.
12. **Unscoped Collection List**: Attempting `list` on `/users` (no `allow list` on root `/users`) or listing `/users/uid_alice/teams` as `uid_bob` -> `PERMISSION_DENIED`.
