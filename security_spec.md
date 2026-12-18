# Security Specification: Zyllaria AI Music Platform

## 1. Data Invariants
- `tracks`: Public music catalog readable by anyone so every signed-in account sees published releases. Only authenticated creators can create tracks with `creatorId == request.auth.uid`, `playCount == 0`, `voteCount == 0`, and zero/absent period counters. Updates require ownership (with all counters immutable) or a valid `playCount` (+1) / `voteCount` (±1) counter change optionally accompanied by monotonic UTC `dayKey`/`weekKey`/`monthKey` rollover updates.
- `albums`: Public EP/album/deluxe catalog readable by anyone. Only authenticated creators can create, update, or delete their own albums, plus single-field `totalPlays` (+1) / `totalVotes` (±1) updates.
- `artists`: Public creator profiles keyed by Firebase Auth UID (no PII). Only the owning user can create/edit/delete their profile and cannot self-modify `followerCount`. Other signed-in users may only increment/decrement `followerCount` by 1.
- `playlists`: Public playlists can be read by anyone; private playlists only by their creator. Writes restricted strictly to the creator.
- `waves`: Public short-form Song Wave videos (duration <= 60s) readable by anyone. Only authenticated creators can create (`creatorId == request.auth.uid`, `likes == 0`, `views == 0`), edit, or delete their own waves, plus single-field `views` (+1) / `likes` (±1) updates.
- `votes`: Readable only by the voter (`userId == request.auth.uid`). Document ID follows `{userId}_{trackId}` pattern. Updates disabled; users can only create or delete their own vote.
- `follows`: Readable only by the follower or followed artist (`followerId == request.auth.uid || artistId == request.auth.uid`). Document ID follows `{followerId}_{artistId}` pattern; self-follows and updates disabled.
- `users`: Strictly owner-only playback and filter preferences (`isExplicitFilterClean`, `volume`, `audioMod`, `updatedAt`) keyed by Firebase Auth UID with zero PII. `list` is disabled; only the owning signed-in user may `get`, `create`, `update`, or `delete` their own document.

## 2. The Dirty Dozen Payloads (Rejection Targets)
1. Identity Spoofing: Track, album, wave, or playlist creation with `creatorId != request.auth.uid`.
2. Ghost Field Injection: Adding `isAdmin: true` or `shadowField: "x"` to any document (blocked by `hasOnly`).
3. Unauthenticated Write: Creating a track, wave, vote, or follow with `request.auth == null`.
4. Vote Tampering: Reading another user's vote, updating a vote, or using a mismatched `{userId}_{trackId}` ID.
5. Negative / Massive PlayCount Hack: Injecting `playCount: 999999999` or decrementing `playCount`.
6. Self-Follow & Counter Inflation: Creating a follow where `followerId == artistId`, or inflating own `followerCount` on `artists/{uid}`.
7. Playlist Hijack: Modifying or deleting another user's playlist without ownership.
8. Unbounded String Denial of Wallet: Injecting a 2MB string into title, description, or caption.
9. Malformed ID Injection: Document IDs containing slashes, spaces, or exceeding 128 chars.
10. Oversized Wave Duration: Creating a `waves` document with `duration > 60` or `likes > 0`.
11. Private Playlist Scraping: Reading another user's playlist where `isPublic == false`.
12. Cross-Account Follow Scraping: Listing all `follows` docs belonging to other users.
