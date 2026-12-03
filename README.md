# Hotel Management System

A hotel website and back office in one app:

- **Guest website**: guests search dates, see live availability and the total price, and book in one short form. No account needed.
- **Online payment with Paystack**: card, bank transfer or USSD. Guests can also *reserve now and pay at the hotel* (you can switch this off).
- **Contact by email and WhatsApp**: a floating WhatsApp button on every page, WhatsApp/email/phone cards, a contact form, and a "Chat about this booking" button that pre-fills the booking reference.
- **Booking confirmation**: guests get a reference (e.g. `HB-7K3M9Q2X`) and a confirmation email, and can look up their booking at `/booking`.
- **Admin dashboard** (`/admin`): occupancy, arrivals and departures, revenue, check-in and check-out, mark bookings paid (cash, POS or transfer), cancel, walk-in and phone bookings, room types and prices, and contact messages.

Built with Node.js, Express and SQLite. One process; the database is a single file in `data/`.

## Run it locally

1. Install Node.js 18 or newer from https://nodejs.org (LTS).
2. In this folder, run:

```bash
npm install
cp .env.example .env     # then edit .env with your hotel details
npm start
```

3. Open http://localhost:3000 for the website and http://localhost:3000/admin for the dashboard. Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`.

Sample room types are added on first start. Edit them in **Admin → Rooms & rates**.

> To test the full booking flow without a Paystack account, set `PAYMENT_SIMULATOR=true` and leave `PAYSTACK_SECRET_KEY` empty. The simulator is off by default, and the app refuses to start with it on in production.

Run the tests with `npm test`.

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

Restart the server after changing `.env`.

## Setting up Paystack

1. Create an account at https://paystack.com, then open **Settings → API Keys & Webhooks**.
2. Copy your **Secret key** into `PAYSTACK_SECRET_KEY`. Use the test key (`sk_test_...`) first.
3. Set `BASE_URL` to your live site address, for example `https://book.yourhotel.com`.
4. In the Paystack dashboard, set the **Webhook URL** to `https://book.yourhotel.com/api/payments/webhook`.

How a payment works:
- When a guest chooses *Pay now*, the room is held for `PAYMENT_HOLD_MINUTES` (default 30) and the guest goes to Paystack checkout.
- After paying, Paystack sends the guest back to `/booking`. The server checks the payment with Paystack, including the amount and currency, and then confirms the booking.
- The webhook confirms the booking even if the guest closes the browser before returning.
- Holds that are never paid expire automatically, and the room becomes available again.
- If a payment arrives after the hold ended, the booking is confirmed only if the room is still free. Otherwise the payment is recorded, the booking stays expired, and both the guest and `CONTACT_EMAIL` get an email so you can refund or offer another room. These bookings show a "PAID BUT NOT CONFIRMED" note in the admin dashboard.

## Email (optional)

Fill in the `SMTP_*` settings to send confirmation emails to guests and booking alerts to `CONTACT_EMAIL`. Any SMTP provider works, for example Gmail with an app password, Zoho, Brevo or Mailgun. Without SMTP, emails are printed to the console.

## Going live

### Deploy on Render

The repository includes a `render.yaml` blueprint that sets up the web service and a 1 GB persistent disk for the database.

1. In Render, choose **New > Blueprint** and pick this GitHub repository.
2. Fill in the settings Render asks for: `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PAYSTACK_SECRET_KEY` and your hotel details. `SESSION_SECRET` is generated for you.
3. After the first deploy, set `BASE_URL` to the site's real address, then set the Paystack webhook URL to `<BASE_URL>/api/payments/webhook`.

Persistent disks need a paid Render plan (Starter). Do not host this app on Vercel or other serverless platforms: they wipe the disk, so bookings would be lost.

### Checklist

- Set `NODE_ENV=production`, a strong `ADMIN_PASSWORD`, and a long random `SESSION_SECRET`. The app will not start in production with the default values.
- If the app runs behind a reverse proxy (Nginx, Caddy, Render, Railway), set `TRUST_PROXY=true` so rate limits see each guest's real IP. If Node faces the internet directly, leave it `false`.
- Set `HOTEL_TIMEZONE` if the server's clock is in a different time zone from the hotel (most cloud servers use UTC).
- Online bookings are limited to stop fake reservations: `BOOKINGS_PER_IP_PER_HOUR`, plus `PAY_AT_HOTEL_MAX_ROOMS` and `PAY_AT_HOTEL_MAX_ACTIVE` for unpaid reservations.
- Serve the site over HTTPS. Most hosts (Render, Railway, a VPS behind Nginx or Caddy) handle this for you.
- Back up `data/hotel.db` regularly.
- Hosting must keep the `data/` folder between restarts. Use a persistent disk on Render or Railway, or any VPS.

## Project layout

```
src/
  server.js        app setup, static files, hold expiry
  config.js        settings from .env
  db.js            SQLite schema, availability calculation
  bookings.js      booking creation, payment application
  paystack.js      Paystack API + webhook signature check
  mailer.js        confirmation / notification emails
  auth.js          admin login session
  ratelimit.js     in-memory rate limiter
  routes/public.js guest API (rooms, bookings, payments, contact)
  routes/admin.js  admin API
public/
  index.html       home page, room list, booking form, contact
  booking.html     confirmation, payment return, find my booking
  admin/           dashboard
test/              automated tests (npm test)
```
