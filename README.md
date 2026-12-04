# Hotel Management System

A hotel website and back office in one app:

- **Guest website**: guests search dates, see live availability and the total price, and book in one short form. No account needed.
- **Online payment with Paystack**: card, bank transfer or USSD. Guests can also *reserve now and pay at the hotel* (you can switch this off).
- **Contact by email and WhatsApp**: a floating WhatsApp button, WhatsApp/email/phone cards, a contact form, and a "Chat about this booking" button that pre-fills the booking reference.
- **Booking confirmation**: guests get a reference (e.g. `HB-7K3M9Q2X`) and a confirmation email, and can look up their booking at `/booking`.
- **Admin dashboard** (`/admin`): occupancy, arrivals and departures, revenue, check-in and check-out, mark bookings paid (cash, POS or transfer), cancel, walk-in and phone bookings, room types and prices, and contact messages.

## Tech stack

| Layer | Tools |
|---|---|
| UI | React 19 with the React Compiler, TypeScript, Tailwind CSS 4 |
| Animation | GSAP (hero intro, scroll reveals, parallax) and Motion, formerly Framer Motion (dialogs, menus, transitions) |
| Data and forms | TanStack Query, React Hook Form, Zod |
| Routing | React Router 8 |
| API | Express 5, TypeScript, SQLite (better-sqlite3), Nodemailer |
| Tests | Vitest, Testing Library, MSW, Supertest |
| Build | Vite 8 |

Requires Node.js 22.22 or newer.

## Getting started

```bash
npm install
cp .env.example .env     # then edit .env with your hotel details
npm run dev
```

Open http://localhost:5173 for the website and http://localhost:5173/admin for the dashboard. Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`.

`npm run dev` starts the API on port 3000 and the Vite dev server on port 5173, which forwards `/api` to the API. Sample room types are added on first start. Edit them in **Admin → Rooms & rates**.

To try the whole booking flow without a Paystack account, either:
- set `PAYMENT_SIMULATOR=true` and leave `PAYSTACK_SECRET_KEY` empty, or
- set `DEMO_MODE=true`, which also loads sample bookings and messages into an in-memory database and turns email off.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API and website with live reload |
| `npm test` | All tests (API and UI) |
| `npm run test:watch` | Tests in watch mode |
| `npm run coverage` | Tests with a coverage report |
| `npm run typecheck` | TypeScript checks for the UI, API and config |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run check` | Type check, lint and test: run before committing |
| `npm run build` | Type check, then build the website (`dist/client`) and the API (`dist/node`) |
| `npm start` | Run the built app: the API also serves the website |

## Project layout

```
src/
  shared/            Code used by both the API and the website
    schemas.ts       Zod schemas: validate API requests and website forms
    types.ts         API response types
    constants.ts     Booking statuses, payment methods, labels
    dates.ts         Calendar-date helpers
  server/            Express API
    config.ts        Settings from environment variables (refuses unsafe production settings)
    context.ts       Builds the services; tests swap in fakes
    bookings.ts      Booking rules: availability, holds, payments, front-desk changes
    inventory.ts     Room availability per night
    payments.ts      Paystack gateway and the payment simulator
    routes/          Public and admin endpoints
    *.test.ts        API and booking-rule tests
  client/            React website
    features/        Home, rooms and booking dialog, my booking, contact, admin
    components/ui/   Buttons, form fields, dialog, badges, scroll reveal
    lib/             API client, formatting
    test/            Test setup, MSW handlers, fixtures
api/index.ts         Vercel serverless entry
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

Vercel can host a **demo** of this app, but not the real thing: its serverless functions cannot keep a database file, so bookings would be lost.

On Vercel the app runs in **demo mode** automatically (`DEMO_MODE` is on by default when the `VERCEL` variable is set):

- Sample rooms, bookings and messages are loaded into an in-memory database. Data resets whenever Vercel starts a fresh instance, and separate instances do not share data.
- Payments are always simulated, even if a Paystack key is set, and no emails are sent.
- The admin login is `demo@example.com` / `demo1234` and is shown on the login page. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in Vercel to use your own (it is then no longer shown).

To deploy, import the GitHub repository at https://vercel.com/new, or run `npx vercel` in this folder. `vercel.json` already sets the build command and routing, and no settings are required.

## Going live

Run the built app on a host that keeps files between restarts: a VPS, or Render or Railway with a persistent disk.

```bash
npm ci
npm run build
npm start
```

- Set `NODE_ENV=production`, a strong `ADMIN_PASSWORD`, a long random `SESSION_SECRET` and `PAYSTACK_SECRET_KEY`. The app refuses to start in production without them.
- If the app runs behind a reverse proxy (Nginx, Caddy, Render, Railway), set `TRUST_PROXY=true` so rate limits see each guest's real IP. If Node faces the internet directly, leave it `false`.
- Set `HOTEL_TIMEZONE` if the server's clock is in a different time zone from the hotel (most cloud servers use UTC).
- Online bookings are limited to stop fake reservations: `BOOKINGS_PER_IP_PER_HOUR`, plus `PAY_AT_HOTEL_MAX_ROOMS` and `PAY_AT_HOTEL_MAX_ACTIVE` for unpaid reservations.
- Serve the site over HTTPS. Most hosts handle this for you.
- The database is `data/hotel.db` (change it with `DB_PATH`). Back it up regularly.
