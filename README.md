# Khata Live

Bilingual (English / தமிழ்) ledger, stock, restock, and day-end cash register for small Indian shops.

## Tech Stack
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, custom `en`/`ta` i18n dictionary, Three.js (`RoomEnvironment`, procedural meshes, automatic 2D fallback), Vite PWA (`vite-plugin-pwa`).
- **Backend:** Express + TypeScript (`server.ts`), Zod input validation, argon2id PIN hashing, HMAC-SHA256 HTTP-only signed cookies, CSRF origin/`X-Requested-With` guard, `sharp` QR image validation/resizing (`<= 1 MB`), and `MessagingProvider` (`wa.me` deep links).
- **Database:** SQLite (`node:sqlite` WAL mode with SQL migrations in `src/db/migrations/` and integer paise currency storage) plus optional Firebase Firestore owner cloud backup (`src/lib/firebase.ts`).

## Environment Variables
See `.env.example`:
- `GEMINI_API_KEY`: Server-side Gemini API key used exclusively by `POST /api/voice/parse`.
- `APP_URL`: Deployed app URL.
- `DATA_DIR`: Directory for SQLite database and uploaded shop QR images (default `./data`).

## Setup & Scripts
```bash
npm install
npm run migrate     # Run SQL migrations
npm run seed        # Optional dev-only demo shop (9876543210 / PIN 1234, zero sample customers/entries)
npm run dev         # Start dev server on port 3000
npm run build       # Build production frontend bundle
npm start           # Start production server on port 3000
```

## Testing
```bash
npm run lint        # TypeScript check (tsc --noEmit)
npm test            # Vitest unit + API integration tests
npm run test:e2e    # Playwright end-to-end tests (EN & TA, desktop & 390px mobile)
```

## Architecture Notes
- Every shop table carries `shop_id` and every query/mutation is scoped to the authenticated session's `shopId`.
- Roles (`admin`, `manager`, `cashier`) are enforced on every Express route handler as well as UI navigation.
- Monetary values are stored as integer paise across DB, API, and UI calculations.
- **Assumption:** Single-file `node:sqlite` (`DatabaseSync` with SQL migrations) runs transactional ledger queries locally inside Express, while Firebase Firestore provides optional owner cloud backup when Google Sign-In is connected.
