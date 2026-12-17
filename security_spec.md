# Security Specification: AetherWave AI Music Platform

## 1. Data Invariants
- `tracks`: Anyone can read published tracks. Only authenticated creators can create tracks with `creatorId == request.auth.uid`. Voting and play counters can only be incremented under verified action rules or owner updates.
- `albums`: Anyone can read published albums. Only authenticated creators can create and manage their own albums.
- `playlists`: Public playlists can be read by anyone. Private playlists only readable by the creator. Writes restricted to creator.
- `votes`: Only authenticated users can vote. Document ID follows `{trackId}_{userId}` pattern. A user can only vote for themselves (`userId == request.auth.uid`).
- `royalties`: Only the creator (`creatorId == request.auth.uid`) or admin can read the royalty summary.

## 2. The Dirty Dozen Payloads (Rejection Targets)
1. Identity Spoofing: Track creation with `creatorId != request.auth.uid`.
2. Ghost Field Injection: Adding `isAdmin: true` or `shadowField: "x"` to a track document.
3. Unauthenticated Vote: Vote creation with null `request.auth`.
4. Vote Tampering: User updating someone else's vote or setting `userId` to a victim's UID.
5. Negative / Massive PlayCount Hack: Injecting `playCount: 999999999` directly without increment action.
6. Royalty Interception: User reading or modifying another creator's royalty statement.
7. Playlist Hijack: Modifying another user's playlist without ownership.
8. Unbounded String Denial of Wallet: Injecting a 2MB string into title or description.
9. Malformed ID Injection: Document IDs with path traversal or script tags.
10. Explicit Badge Bypass: Overwriting explicit flag on locked content.
11. Premature Scheduled Track Leaking: Non-owners attempting to list draft/unreleased private items.
12. Terminal State Tampering: Forging payout status or system settlement flags.
