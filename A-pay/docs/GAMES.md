# A-Pay Play

The games frontend is an independent Vite app in `games-web/`; the payment portal stays in `web/`. The game API is mounted at `/api/games` on the A-Pay server and uses the existing bearer session from `/api/auth/login`. Only authenticated accounts can join; game management endpoints additionally require the existing `admin` role.

## Run locally

Run `npm install` once from `A-pay/`. Start the A-Pay API and merchant portal with `npm run dev`, then start the standalone games app in another terminal with `npm run dev:games`. Open `http://localhost:5174` for A-Pay Play and `http://localhost:5173` for the payment portal. Both Vite apps proxy API requests to the A-Pay server at `http://localhost:3000`.

To run only the game app and API, use two terminals: `npm run dev:server` and `npm run dev:games`. Sign in on the games site with an existing A-Pay merchant or admin account.

For local sandbox accounts, run `npm run db:seed:games`. It creates a player account (`gamer.demo@a-pay.local` / `PlayLocal2026!`) and an admin account (`games.admin@a-pay.local` / `ManageGames2026!`), but creates no games, wallet funds, or payment records. The seed command refuses to run in production. Create games from the admin dashboard and use the logged-in **Add funds** flow to create a real A-Pay sandbox or live payment request.

To clear sandbox transactions, webhook logs, and game activity while preserving all user accounts and payment settings, run `npm run db:clean:sandbox`. It refuses to run in production or unless mock sandbox mode is enabled.

## Wallet handling

The available game balance comes from A-Pay's existing verified merchant transaction balance. A game entry or prize is recorded atomically in both `transactions` (as a successful `apay_wallet` withdrawal or deposit with a zero platform fee) and the game audit ledger. The balance continues to be calculated by the existing transaction repository, so entries reduce the existing A-Pay account balance and prizes increase it. No balance or price from the browser is trusted. Only successful existing A-Pay deposits contribute to the balance.

Game entry requests require an `Idempotency-Key` header. A draw key is scoped to the authenticated user; a room permits one card per user. A repeat request returns the already purchased entry. Wallet movement, game entry, and audit record share a SQLite transaction.

## User endpoints

- `GET /api/games/summary` — wallet balance, draws, rooms (including the latest called ball), tickets, Bingo cards, and recent game wallet activity. The server also checks scheduled draws every 15 seconds, activating them at their start time and finalizing expired draws.
- `POST /api/games/draws/:drawId/tickets` — buy one ticket with `Idempotency-Key`.
- `POST /api/games/bingo/rooms/:roomId/join` — join once and receive a server-generated 5×5 card, with `Idempotency-Key`.
- `POST /api/games/bingo/rooms/:roomId/claim` — validate the configured Bingo pattern against server-called numbers and atomically award the prize to the first valid claimant.

## Admin endpoints

- `POST /api/games/admin/draws` — create a draw. `starts_at` and `closes_at` are Unix seconds; entry fee, prize, and ticket cap are positive/valid integer ETB amounts.
- `POST /api/games/admin/draws/:drawId/status` — set `active`, `paused`, or `closed`. Closing ends entries immediately; reopening a scheduled draw is allowed before its configured close time.
- `POST /api/games/admin/draws/:drawId/finalize` — finalize an expired draw manually. The automatic summary lifecycle also finalizes expired draws once and selects the ticket using Node's cryptographic random source.
- `POST /api/games/admin/bingo/rooms` — create a room with a `horizontal`, `vertical`, `diagonal`, or `full_house` pattern.
- `POST /api/games/admin/bingo/rooms/:roomId/call` — manually call the next unique number using server-side cryptographic randomness. Active rooms also call a unique number automatically about every six seconds; calls are audit logged and clients refresh every four seconds. The backend still validates Bingo claims against its own called-number ledger.

## Database

Migration `012_gaming_platform.sql` adds draws, tickets, Bingo rooms/cards/calls, game wallet movement references, and immutable audit events. It is applied by the existing startup migration runner. No new environment variables are required. Existing merchant transaction and payment APIs are unchanged.

For public product research and the UX choices it informed, see [GAME_UX_RESEARCH.md](GAME_UX_RESEARCH.md).

The current account model only has admin and merchant roles. Therefore the game module is available to authenticated merchant accounts using their A-Pay balance; it does not add a separate player-registration or wallet product. The logged-in games header exposes Telebirr and CBE Birr deposit creation through the existing A-Pay direct deposit API. Bingo clients refresh room status and called numbers every four seconds; this project has no existing WebSocket service.
