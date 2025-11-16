# ThreadSlicer Server

Backend API for the ThreadSlicer Chrome extension. Provides Gmail thread summarization, user tracking, and Stripe-powered subscriptions.

## Requirements

- Node.js 18+
- SQLite (handled automatically via `better-sqlite3`)
- OpenAI + Stripe credentials

## Setup

```bash
cd server
npm install
cp .env.example .env # then fill in values
```

## Running

```bash
npm start         # starts Express on PORT (default 4000)
npm run dev       # starts with nodemon for hot reload
```

The API exposes:
- `POST /api/summarize-thread`
- `GET /api/me`
- `POST /api/billing/create-checkout-session`
- `POST /api/stripe/webhook`

## Database

SQLite file defaults to `threadslicer.db` in the repo root. Adjust via `DATABASE_FILE`. Schema lives in `schema.sql` and is executed automatically on boot. To reset the DB simply delete the file.

## Environment

Key variables:

- `PORT` – server port
- `OPENAI_API_KEY` / `OPENAI_MODEL`
- `FREE_LIMIT` / `PRO_LIMIT`
- `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`
- `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`
- `DATABASE_FILE`
- `CORS_ORIGIN` – optional comma-separated allow-list

## Stripe Webhooks

Expose `/api/stripe/webhook` publicly and configure the endpoint in your Stripe dashboard. Provide the same signing secret via `STRIPE_WEBHOOK_SECRET`.

## Development Notes

- The Chrome extension expects the server at `https://localhost:4000`. Use a local certificate or adjust `API_BASE` in `extension/popup.js`.
- `deviceId` stored by the extension maps to users in SQLite and is used for quota tracking.
- Billing routes are minimal and intended for MVP experimentation.
