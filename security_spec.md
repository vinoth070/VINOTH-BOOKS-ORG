# VINOTH BOOKS — Firestore Security Specification

## 1. Data Invariants
1. Public visitors may only read published books (`published == true`), public categories, public site content, and public reviews. Draft or unpublished books are accessible only to verified administrators.
2. Private customer profiles (`/users/{userId}`) contain PII (`email`) and are strictly isolated to `isOwner(userId)` or `isAdmin()`. Blanket reads are prohibited.
3. Users may only create, list, read, and delete wishlist entries under their own `/users/{userId}/wishlist/{bookId}` path, and `userId` inside the document must match `request.auth.uid`.
4. Users cannot self-assign or elevate admin roles (`/admins/{userId}` is strictly Owner/Admin controlled).
5. Every string field enforces strict `.size()` bounds and every single-document operation validates `isValidId()` to prevent resource exhaustion and ID poisoning.
6. Updates enforce schema validation (`isValid[Entity](incoming())`) plus `affectedKeys().hasOnly(...)` allowlists and immutable ownership fields.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Draft Book Read**: Anonymous `get /books/draft-1` where `published == false` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on User Profile**: Authenticated user writes `{ uid, name, email, createdAt, isAdmin: true }` -> `PERMISSION_DENIED` (`hasOnly` rejection).
3. **Cross-User PII Read**: User A attempts `get /users/userB` -> `PERMISSION_DENIED`.
4. **Spoofed Admin Email without Verification**: Token with `email: "kalikalivino17@gmail.com"` and `email_verified: false` writes `/books/b1` -> `PERMISSION_DENIED`.
5. **Self-Assigned Admin Escalation**: Customer writes `/admins/{uid}` with `{ uid, role: "owner" }` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/books/` with a 500-character or slash-injected ID -> `PERMISSION_DENIED`.
7. **Oversized String Payload (Denial of Wallet)**: Creating a review with a 50,000-char comment -> `PERMISSION_DENIED`.
8. **Identity Spoofing on Review**: User A creates `/reviews/rev1` with `userId: "userB"` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: User A updates `/users/userA` attempting to alter `uid` or `createdAt` -> `PERMISSION_DENIED`.
10. **Invalid Rating Value Poisoning**: User A submits review with `rating: 99` or `rating: "five"` -> `PERMISSION_DENIED`.
11. **Cross-User Wishlist Write**: User A writes `/users/userB/wishlist/book_1` -> `PERMISSION_DENIED`.
12. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to post a review -> `PERMISSION_DENIED`.
