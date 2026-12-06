# Security Specification: Khata Live Cloud Backups

## 1. Data Invariants
- A `ShopBackup` document under `/users/{userId}/backups/{backupId}` belongs strictly to the verified Firebase user whose `request.auth.uid == userId`.
- `ownerUid` must equal `request.auth.uid` on create and remain immutable on update.
- `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
- `snapshotJson` size is strictly bounded (`<= 500000` characters), and `shopName`, `shopId`, and `backupId` match bounded regex/size limits.
- Unauthenticated or unverified email users cannot read or write backups.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/u1/backups/b1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) attempting create -> `PERMISSION_DENIED`
3. User `u2` reading or listing `/users/u1/backups` -> `PERMISSION_DENIED`
4. User `u1` creating backup with `ownerUid: "u2"` (identity spoofing) -> `PERMISSION_DENIED`
5. Shadow field injection (`isAdmin: true`) on create -> `PERMISSION_DENIED`
6. Oversized `backupId` (> 128 chars) or invalid characters (`../etc`) -> `PERMISSION_DENIED`
7. Oversized `snapshotJson` (> 500,000 chars) -> `PERMISSION_DENIED`
8. Spoofed client `createdAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`
9. Updating immutable `ownerUid` or `createdAt` -> `PERMISSION_DENIED`
10. Updating backup with invalid `category` enum (`"crypto"`) -> `PERMISSION_DENIED`
11. Unrelated collection access `/shops/s1` -> `PERMISSION_DENIED` (global catch-all deny)
12. Deleting another user's backup `/users/u1/backups/b1` as `u2` -> `PERMISSION_DENIED`
