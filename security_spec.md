# Security Spec

## Data Invariants
1. A user document (`/users/{userId}`) can only be accessed (`get`) and modified (`create`/`update`) by its verified owner (`request.auth.uid == userId`), never listed globally, and never deleted by clients.
2. System-managed fields (`profile.coins`, `isAdmin`, `isBanned`, `role`, `verifiedBalance`) CANNOT be injected or inflated by clients; coin mutations and purchases happen solely via authenticated server API routes / Admin SDK.
3. Top-level keys and nested profile/progress array lengths are strictly bounded (`hasOnly`, `games <= 100`, `achievements <= 300`, `missions <= 50`, `recentlyPlayed <= 50`, `name <= 64`) to prevent shadow fields and oversized payloads.
4. Leaderboards, competitive profiles, economy ledgers, security records, rate limits, and idempotency keys are strictly server-authoritative (`allow write: if false`).
5. Admin access requires either an authoritative `/admins/{uid}` record, a verified custom claim, or verified bootstrapped admin email (`email_verified == true`), never an unverified email string.

## Dirty Dozen Payloads
1. Attempt to create `/users/{otherUid}` with another UID (`userId != request.auth.uid`). -> `PERMISSION_DENIED`
2. Attempt to create `/users/{uid}` with `profile.coins: 9999` above starter ceiling. -> `PERMISSION_DENIED`
3. Attempt to update `profile.coins` upward from `100` to `9999`. -> `PERMISSION_DENIED`
4. Attempt to `get` or `list` another user's `/users/{otherUid}` PII document. -> `PERMISSION_DENIED`
5. Attempt to inject `isAdmin: true` or `role: 'admin'` on `users/{uid}` or `profile`. -> `PERMISSION_DENIED`
6. Attempt to inject an unknown ghost field (`shadowFlag: true`) into `/users/{uid}` or `/cloudSaves/{saveId}`. -> `PERMISSION_DENIED`
7. Attempt to inject a >64 char or 2MB string into `profile.name` or oversized `games` list (>100). -> `PERMISSION_DENIED`
8. Attempt to send a non-map value (`profile: []`) instead of Map or write with `email_verified: false`. -> `PERMISSION_DENIED`
9. Attempt to create `/users/{uid}` without required `profile.name` or mutate immutable `userId`. -> `PERMISSION_DENIED`
10. Attempt to delete own `/users/{uid}` or read `/admins/{uid}` with unverified email. -> `PERMISSION_DENIED`
11. Attempt to tamper with `/users/{uid}` while `/userSecurity/{uid}.isBanned == true`. -> `PERMISSION_DENIED`
12. Attempt to write directly to `/leaderboards`, `/rankedLeaderboards`, `/userEconomy`, `/rateLimits`, or `/processedActions`. -> `PERMISSION_DENIED`
