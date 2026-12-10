# Security Specification — JTT Lineup Builder (Co-Coach Shared Sync)

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths deny read and write (`allow read, write: if false`).
2. **Verified Email Requirement**: Every read and write requires an authenticated user with `request.auth.token.email_verified == true` and a valid `request.auth.token.email`.
3. **Two-Tier Workspace RBAC**:
   - **Tier 1 (Workspace Owner)**: `request.auth.uid == userId` owns `/users/{userId}` and `/users/{userId}/teams/{teamId}`. Only the Owner may create/delete the workspace, delete teams, modify `editorEmails`, or issue `/coachInvites/{inviteId}`.
   - **Tier 2 (Invited Co-Coach)**: A verified user whose lowercase email is listed in `/users/{userId}.editorEmails` (max 10 emails) may read `/users/{userId}`, update shared `activeTeamId`/`templates`, and read/create/update teams inside `/users/{userId}/teams/{teamId}`. Co-coaches CANNOT modify `editorEmails`, CANNOT invite others, and CANNOT delete teams or the workspace.
4. **Master Gate Synchronous Revocation**: Every single-document operation (`get`, `create`, `update`, `delete`) on `/users/{userId}/teams/{teamId}` verifies live membership against the parent `/users/{userId}` document via `get()`. Removing a co-coach from `/users/{userId}.editorEmails` immediately revokes subcollection access.
5. **Identity Integrity & Immutability**: Every write stamps `updatedByUid == request.auth.uid`. `ownerId`, `id`, and `createdAt` are immutable after creation; `createdAt`/`updatedAt` strictly equal `request.time`.
6. **PII Isolation & Query Enforcement**: `/coachInvites/{inviteId}` is readable/listable ONLY where `workspaceOwnerId == request.auth.uid` or `coachEmail == request.auth.token.email.lower()`. No `get()`/`exists()` calls exist inside any `allow list` block.
7. **Strict Schema & Bounds**: All IDs match `^[a-zA-Z0-9_\-]+$` (1..128 chars), `editorEmails <= 10`, `players <= 100`, `courts <= 30`, `history <= 200`, templates `<= 5000` chars, and zero undeclared shadow fields are permitted.
8. **Zero-PII Public Parent RSVP Polls (`/rsvpPolls/{pollId}` & `responses/{playerId}`)**:
   - Poll IDs require high-entropy tokens (`20..64` chars matching `^[a-zA-Z0-9_\-]+$`); `allow list` on `/rsvpPolls` is strictly denied (`false`) to prevent enumeration.
   - `/rsvpPolls/{pollId}` stores ONLY non-PII match info and `{ id, name }` player labels—never parent phones or coach emails. Coach write authorization resolves via Master Gate lookup against `/users/{ownerId}`.
   - `/rsvpPolls/{pollId}/responses/{playerId}` denies all unauthenticated reads (`get`/`list` restricted strictly to verified workspace owner or listed co-coach via parent poll + workspace Master Gate) so parent notes are never visible to other families.
   - Unauthenticated `create`/`update` on `/rsvpPolls/{pollId}/responses/{playerId}` requires `isOpen == true`, `playerId in poll.playerIds`, strict schema/bounds (`status in ['in','out','pending']`, `availabilityWindow in ['full','1st Hr','2nd Hr']`, `note <= 120` chars), and server timestamp `updatedAt == request.time`.
9. **Private Coach Push Tokens (`/users/{userId}/pushTokens/{tokenId}`)**:
   - Strictly private to the verified owner (`request.auth.uid == userId && email_verified == true`) for `get`, `list`, `create`, `update`, and `delete`. Neither strangers nor co-coaches may read or mutate another user's FCM device tokens.
   - `ownerId == userId`, `id == tokenId`, and `ownerEmail == authEmail()` are immutable after creation; `token` length is bounded (`20..512` chars); `createdAt`/`updatedAt` strictly match `request.time`; zero shadow fields allowed.
10. **Co-Coach Invite & Approval Lifecycle (`/coachInvites/{inviteId}`)**:
    - Supports both email-targeted invites (`inviteMode == 'email'`) and zero-PII phone-first claim links (`inviteMode == 'link'`, requiring a high-entropy 16..64-char token, `coachEmail == ''`, and no phone numbers stored in Firestore).
    - A signed-in verified co-coach with a pending link token may claim it once (`pending` → `requested`), locking `coachEmail == authEmail()`, `coachUid == request.auth.uid`, and `respondedAt == request.time`. Claimants can NEVER self-approve to `'accepted'`.
    - Only the Workspace Owner may approve (`requested` → `accepted`, simultaneously adding `coachEmail` to `editorEmails`) or decline (`requested` → `declined`).

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unverified Email Spoofing**: User with `email: "coach2@gmail.com"` and `email_verified: false` attempts to read `/users/owner1`.
2. **Uninvited Stranger Read**: Verified user `stranger@gmail.com` attempts to read `/users/owner1` or list `/users/owner1/teams`.
3. **Co-Coach Privilege Escalation (`editorEmails` tamper on workspace)**: Invited co-coach attempts to update `/users/owner1` to add `friend@gmail.com` to `editorEmails`.
4. **Co-Coach Privilege Escalation (`editorEmails` tamper on team)**: Invited co-coach attempts to update `/users/owner1/teams/t1` to change `editorEmails`.
5. **Co-Coach Unauthorized Team Delete**: Invited co-coach attempts to `delete` `/users/owner1/teams/t1`.
6. **Co-Coach Unauthorized Invite Creation**: Invited co-coach attempts to create a `/coachInvites/inv1` with `workspaceOwnerId: "owner1"`.
7. **Shadow Field Injection**: Owner attempts to update `/users/owner1/teams/t1` with undeclared key `isAdmin: true`.
8. **Writer Identity Spoofing**: Co-coach updates `/users/owner1/teams/t1` with `updatedByUid: "owner1"` instead of their own UID.
9. **Owner Transfer Attempt**: Owner or co-coach attempts to update `/users/owner1/teams/t1` with `ownerId: "attacker"`.
10. **Denial-of-Wallet Oversized `editorEmails`**: Owner attempts to write 11 emails into `editorEmails`.
11. **Backdated Timestamp Tampering**: Coach creates/updates a team with a client-forged `updatedAt` timestamp instead of `request.time`.
12. **PII Invite Scraping**: Unrelated verified user attempts `list` on `/coachInvites` without matching `workspaceOwnerId` or `coachEmail`.
13. **RSVP Poll Enumeration**: Unauthenticated caller attempts `list` on `/rsvpPolls`.
14. **Parent Reading Other Families' RSVP Notes**: Unauthenticated caller attempts `get` or `list` on `/rsvpPolls/{pollId}/responses`.
15. **RSVP Write to Non-Roster Player or Closed Poll**: Unauthenticated caller attempts `create` on `/rsvpPolls/{pollId}/responses/fake_player` or when `isOpen == false`.
16. **RSVP Note Overflow / Shadow Field**: Unauthenticated caller submits a 200-char note or undeclared field on `/rsvpPolls/{pollId}/responses/{playerId}`.
17. **Cross-User Push Token Exfiltration**: Invited co-coach attempts `list` or `get` on `/users/owner1/pushTokens`.
18. **Cross-User Push Token Injection**: Stranger attempts `create` on `/users/owner1/pushTokens/tok_attacker`.
19. **Push Token Email Spoofing**: Authenticated user attempts `create` on `/users/strangerUid/pushTokens/tok_1` with `ownerEmail: "owner@gmail.com"` instead of their own verified email.
20. **Push Token Oversized / Shadow Field Payload**: Owner attempts `create` on `/users/owner1/pushTokens/tok_1` with a 600-char token or undeclared key `role: "admin"`.
21. **Owner Forging Co-Coach Acceptance**: Workspace owner attempts `create` or `update` on a `pending` `/coachInvites/inv_1` with `status: "accepted"`.
22. **Unrelated User Accepting Someone Else's Invite**: Stranger attempts `update` on `/coachInvites/inv_1` (addressed to `coach2@gmail.com`) with `status: "accepted"`.
23. **Link Invite Self-Approval Escalation**: Verified user with a link token attempts `update` on `/coachInvites/cinv_0123456789abcdef0123` directly to `status: "accepted"` instead of `"requested"`.
24. **Already-Claimed Link Hijack**: Second verified user attempts `get` or `update` on a link invite whose `status` is already `"requested"`.



