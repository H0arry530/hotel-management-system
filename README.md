# Hotel Management System

A hotel website and a separate staff app, sharing one API:

- **Guest website**: guests search dates, see live availability and the total price, and book in one short form. No account needed.
- **Online payment with Paystack**: card, bank transfer or USSD. Guests can also *reserve now and pay at the hotel* (you can switch this off).
- **Contact by email and WhatsApp**: a floating WhatsApp button, WhatsApp/email/phone cards, a contact form, and a "Chat about this booking" button that pre-fills the booking reference.
- **Booking confirmation**: guests get a reference (e.g. `HB-7K3M9Q2X`) and a confirmation email, and can look up their booking at `/booking`.
- **Staff app** (its own site, hidden from guests and search engines): each staff member has their own login and a role.
  - **Front desk**: occupancy, arrivals and departures, check-in to specific room numbers, check-out, payments (cash, POS or transfer), cancellations, walk-in and phone bookings, and contact messages.
  - **Room board**: every room's cleaning status (clean, inspected, needs cleaning, out of order) and who is staying in it. Rooms are marked for cleaning at check-out, and out-of-order rooms come off sale.
  - **Inventory**: every product's units in the store, bar and restaurant, with what is left, finished and running low, and its value. Stock is **bought in** to the store, **issued** to the bar or restaurant, **sold**, or **adjusted** (breakage, waste, count corrections). Levels are summed from that history, and every line records who did it and when.
  - **Sales**: the bar and restaurant record what they sell. Stock items come out of that department's stock; meals can be typed in.
  - **Remittances**: each department hands in its takings, and an auditor or manager confirms or queries them. Nobody can confirm their own.
  - **Finance**: by day, week or month and per department, what should have come in (recorded sales, desk payments) against what was handed in. Shows what is short, awaiting check or queried, plus online payments and stock purchases.
  - **Dashboard**: occupancy, guests in house, rooms free tonight, arrivals and departures, stock alerts, and money handed in today.
  - **Setup** (managers): room types and rates, room numbers, and staff accounts.

| Role | Can use |
|---|---|
| Manager | Everything |
| Reception | Dashboard, bookings, check-in/out, payments, walk-ins, room board, messages, reception remittances |
| Housekeeping | The room board only |
| Storekeeper | Inventory: products, issuing stock, stock counts and write-offs |
| Purchaser | Inventory: buying stock in, products |
| Auditor | Read-only dashboard, bookings, room board, inventory and sales; finance; confirms or queries remittances |
| Bar / Restaurant | Their own department's sales and remittances; inventory (read-only) |

The API checks the role on every request (`packages/shared/src/permissions.ts`); the staff app uses the same table to decide what to show.

## Tech stack

| Layer | Tools |
|---|---|
| UI | React 19 with the React Compiler, TypeScript, Tailwind CSS 4 |
| Animation | GSAP (hero intro, scroll reveals, parallax) and Motion, formerly Framer Motion (dialogs, menus, transitions) |
| Data and forms | TanStack Query, React Hook Form, Zod |
| Routing | React Router 8 |
| API | Express 5, TypeScript, PostgreSQL (`pg`; embedded PGlite when no server is set), Nodemailer |
| Tests | Vitest, Testing Library, MSW, Supertest |
| Build | Vite 8, esbuild (API bundle), npm workspaces |

Requires Node.js 22.13 or newer.

## Getting started

```bash
npm install
cp .env.example .env     # then edit .env with your hotel details
npm run dev
```

| | Address | |
|---|---|---|
| Guest site | http://localhost:5173 | |
| Staff app | http://localhost:5174 | Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` (the first manager) |
| API | http://localhost:3000/api | Both sites forward `/api` here |

Sample room types and room numbers are added on first start. Add staff in **Staff**, and rooms in **Rooms & rates**.

To try everything without a Paystack account, either:
- set `PAYMENT_SIMULATOR=true` and leave `PAYSTACK_SECRET_KEY` empty, or
- set `DEMO_MODE=true`, which also loads sample bookings, room statuses and messages into an in-memory database, adds one login per role (shown on the staff login page), and turns email off.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API, guest site and staff app with live reload |
| `npm test` | All tests (API, shared code, both apps) |
| `npm run test:watch` | Tests in watch mode |
| `npm run coverage` | Tests with a coverage report |
| `npm run typecheck` | TypeScript checks for every workspace |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run check` | Type check, lint and test: run before committing |
| `npm run build` | Type check, then build both sites and bundle the API |
| `npm start` | Run the built API; it also serves the built guest site |

## Project layout

```
apps/
  web/                 Guest site (React): home, rooms, booking, payment, contact
  admin/               Staff app (React): dashboard, bookings, check-in/out, room board,
                       rooms & rates, staff, messages
  api/                 Express API
    src/config.ts      Settings from environment variables (refuses unsafe production settings)
    src/auth.ts        Staff logins, sessions and role checks
    src/bookings.ts    Booking rules: availability, holds, payments, check-in/out
    src/db.ts          PostgreSQL (DATABASE_URL, or embedded PGlite) and the table definitions
    src/inventory.ts   Room availability per night (sellable rooms = active, not out of order)
    src/stock.ts       Products, stock levels from the movement history, bar/restaurant sales
    src/money.ts       Remittances and the finance report
    src/routes/        Public, front desk, rooms, stock, money and staff endpoints
    src/setup.ts       Seeding and the demo reset
    src/*.test.ts      API tests
packages/
  shared/              Used by all three
    src/schemas.ts     Zod schemas: validate API requests and forms
    src/permissions.ts What each staff role may do
    src/types.ts       API response types
    src/ui/            Buttons, form fields, dialog, badges
    src/client/        API client, formatting, site settings hook
scripts/
  vite-app.ts          Vite and test settings shared by both sites
  vercel-output.mjs    Writes each site's Vercel deployment (see below)
```

## Your contact details

Set these in `.env`. They appear across the site and in emails:

| Setting | Example |
|---|---|
| `HOTEL_NAME` | Grand Haven Hotel |
| `CONTACT_EMAIL` | reservations@yourhotel.com |
| `CONTACT_PHONE` | +234 803 123 4567 |
| `WHATSAPP_NUMBER` | `2348031234567` (country code, digits only, no `+` or leading `0`) |
| `HOTEL_ADDRESS` | 12 Example Street, Lagos |
| `HOTEL_TIMEZONE` | `Africa/Lagos` |

Restart the server after changing `.env`. `.env.example` lists every setting.

## Setting up Paystack

1. Create an account at https://paystack.com, then open **Settings → API Keys & Webhooks**.
2. Copy your **Secret key** into `PAYSTACK_SECRET_KEY`. Use the test key (`sk_test_...`) first.
3. Set `BASE_URL` to your live site address, for example `https://book.yourhotel.com`.
4. In the Paystack dashboard, set the **Webhook URL** to `https://book.yourhotel.com/api/payments/webhook`.

How a payment works:
- When a guest chooses *Pay now*, the room is held for `PAYMENT_HOLD_MINUTES` (default 30) and the guest goes to Paystack checkout.
- After paying, Paystack sends the guest back to `/booking`. The server checks the payment with Paystack, including the amount and currency, and then confirms the booking.
- The webhook confirms the booking even if the guest closes the browser before returning. If processing fails temporarily, it replies with an error so Paystack retries.
- Holds that are never paid expire automatically, and the room becomes available again.
- If a payment arrives after the hold ended, the booking is confirmed only if the room is still free. Otherwise the payment is recorded, the booking stays expired, and both the guest and `CONTACT_EMAIL` get an email so you can refund or offer another room. These bookings show a "PAID BUT NOT CONFIRMED" note in the admin dashboard.

## Email (optional)

Fill in the `SMTP_*` settings to send confirmation emails to guests and booking alerts to `CONTACT_EMAIL`. Any SMTP provider works, for example Gmail with an app password, Zoho, Brevo or Mailgun. Without SMTP, emails are printed to the console.

## Demo on Vercel

On Vercel the API runs in **demo mode** automatically:

- Sample rooms, bookings, room statuses, two weeks of stock and sales, remittances (one queried) and messages are loaded. They are put back every 24 hours (`DEMO_RESET_HOURS`), or when a manager clicks **Reset demo data**.
- Payments are always simulated and no emails are sent.
- The staff login page offers one demo login per role (password `demo1234`). Set `ADMIN_PASSWORD` in Vercel to give them a private password instead (they are then no longer shown).

**Connect a database.** Vercel runs several copies of the API, and they only share data through a database. In the guest site's Vercel project, open **Storage → Create Database → Neon (Postgres) → Connect**, which sets `DATABASE_URL`, then redeploy. Without it, each copy keeps its own in-memory data, so a booking made on the guest site may not show in the staff app.

It deploys as **two Vercel projects** from the same repository:

| Project | Root Directory | Serves | Environment variable |
|---|---|---|---|
| Guest site | `apps/web` | The guest site, and the API at `/api` | `DATABASE_URL` (set by the Neon connection) |
| Staff app | `apps/admin` | The staff app; `/api` is forwarded to the guest site's API | `API_ORIGIN` = the guest site's address, e.g. `https://grandhaven.vercel.app` |

For each: import the repository at https://vercel.com/new, set the **Root Directory**, add the environment variable, and deploy. Each app's `vercel.json` sets the install and build commands. The build writes Vercel's deployment output directly (`scripts/vercel-output.mjs`), so what is tested locally is what runs there.

The staff app forwards `/api` instead of calling the guest site's address directly, so its login cookie belongs to the staff app's own domain. The staff app is marked `noindex` and is not linked from the guest site.

## Going live

Run the built API on a host that keeps files between restarts: a VPS, or Render or Railway with a persistent disk. It serves the guest site too; host the staff app (`apps/admin/dist`) on its own address, forwarding `/api` to the API.

```bash
npm ci
npm run build
npm start
```

- The first start creates a manager account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Log in to the staff app and add the rest of the team in **Staff**.
- Set `NODE_ENV=production`, a strong `ADMIN_PASSWORD`, a long random `SESSION_SECRET` and `PAYSTACK_SECRET_KEY`. The app refuses to start in production without them.
- If the app runs behind a reverse proxy (Nginx, Caddy, Render, Railway), set `TRUST_PROXY=true` so rate limits see each guest's real IP. If Node faces the internet directly, leave it `false`.
- Set `HOTEL_TIMEZONE` if the server's clock is in a different time zone from the hotel (most cloud servers use UTC).
- Online bookings are limited to stop fake reservations: `BOOKINGS_PER_IP_PER_HOUR`, plus `PAY_AT_HOTEL_MAX_ROOMS` and `PAY_AT_HOTEL_MAX_ACTIVE` for unpaid reservations.
- Serve the site over HTTPS. Most hosts handle this for you.
- Set `DATABASE_URL` to a PostgreSQL database (Neon, Supabase, or your own) and back it up regularly. Without one, the API uses an embedded database in `data/pglite` (change it with `DATA_DIR`), which suits a single server only.
