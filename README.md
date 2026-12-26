# Vendeloizi

Vendeloizi is a phone app for small clothing sellers. Take a photo of a garment, and it is published in your store and in your stock list in about a minute. Buyers see the garment, pick a size and order on WhatsApp.

It is built for a seller with a mid-range Android phone, a few spare minutes and little patience for forms. The photo does most of the work: the app cleans its background, and an optional AI preview shows the garment on a model next to the real photo.

**Live app:** https://vendeloizi.vercel.app. Tap "Try the demo" to look around with no sign-up, or create a free account.

Built for HackTheFashion Global'26, track Try-On Commerce. The try-on step uses the Clothsy AI try-on API.

## Who it is for

- Owners of small clothing shops, market stalls and home sellers who sell through WhatsApp and social media.
- Buyers who open a store link on their phone and want to know if a size is available.

## Features

- Sign up, create a store with a public link, WhatsApp number and currency.
- Capture a garment with the camera or the gallery. Photos are compressed on the phone before upload.
- Background cleanup and an AI preview on a model. The steps run while the seller fills in the details, the preview can be skipped, and a failed step can be retried.
- Optional name, category and color suggestions. They are off in the live app (see Honest status).
- A shared demo that opens in one tap. Visitors can publish garments and sell units, but cannot change the store or remove what is already published.
- Review screen with the real photo and the AI preview side by side, editable fields, sizes with piece counts, and Publish or Save draft.
- Store panel: sold today, last 7 days, stock and sizes running low, with a sales chart and the latest sales. A side menu on a computer, a bottom bar on a phone.
- Garments with search, category and status filters, drafts, hidden and sold-out states. One-tap "Sold one" with undo on a phone, a full table on a computer.
- Sales history for today, 7 or 30 days, with undo. It lists what the seller marks as sold. Test payments made online show up on their own. The app does not read WhatsApp.
- **See it on someone like you.** The seller asks for the garment on more AI-generated models, one by one. Buyers pick a model at the top of the store and every garment that has that view changes to it, next to the real photo. Buyers never upload a photo of themselves. It shows the style and does not predict fit.
- **Test payment online, in the demo store only.** The buyer picks a size, the unit is held for 15 minutes, and an approved test payment lowers the stock and records the sale. Other stores keep WhatsApp only.
- Public catalogue at `/s/<your-store>` with a category filter, size availability and an "Order on WhatsApp" button that fills in the garment name, size and price.
- Hide or delete a garment. Hidden garments and their photos are no longer served to buyers.
- A privacy page that explains what is stored and sent to which service.
- English and Spanish, and a light and a dark theme. The first visit follows the browser and the device; a switch on the page changes both.

## Honest status

What runs in the live app: real Clothsy AI previews and real background cleanup. Name suggestions are off there, so the seller types the name, category and color.

What runs by default in a fresh copy of this repository, and what is not verified yet:

- **Default mode is mock.** With the default `.env.example` values, every AI step is a labelled mock. Mock results carry the text "Mock preview, not real AI" in the interface and inside the image. No provider is called and nothing is paid.
- **Background cleanup (`u2netp`) is real and runs on the server.** It needs no key. Turn it on with `AI_CUTOUT_PROVIDER=u2netp`.
- **Clothsy AI works against the live service.** On 24 December 2026 one garment image went through the deployed app: the preview came back in under 30 seconds and kept the color, stripes and buttons. That garment image was AI-generated for the test. More garment types and real photos are still to be checked. The unit tests use fake responses.
- **Gemini suggestions are implemented but not yet verified against the live service.** The adapter is covered by unit tests that use fake responses. Turn it on with `AI_VISION_PROVIDER=gemini`.
- **Two of the six planned model photos are in the repository.** They are AI-generated adults, not real people. A model without a photo is not offered. If one is missing or invalid, the on-model step reports that it is not available and the seller publishes with the real photo.
- **Tested on a simulated phone.** The checks run in Chromium at 360 x 740. Real phones and Safari are still to be checked.
- **Payments are test only.** The online payment uses Mercado Pago Checkout Pro in test mode, or a labelled simulation. It turns itself off unless the account behind the token is a Mercado Pago test user, so it cannot charge real money. It has not been verified against the live Mercado Pago service yet: the tests use fake responses.
- **Extra model views** use the same Clothsy step as the main preview. They are tested with the mock and still to be checked against the live service.

## Built during the hackathon

Vendeloizi is a new project. The first commit is from 24 December 2026, inside the submission period, and everything in this repository was built after that date except the open-source packages, fonts and model weights listed under Licences.

## Architecture in brief

- **Frontend and server:** Next.js 16 (App Router) with React 19. Server components read data, server actions and route handlers write it, and the client uses `Result` objects instead of thrown errors for expected failures.
- **Data:** Supabase for Postgres, Auth and Storage. Row Level Security keeps each seller to their own rows. Stock changes, status changes and AI quota go through SQL functions that lock the rows they change, which is meant to stop concurrent sales from overselling. A sale and its stock change are saved together, or not at all. The database tests cover this. Product photos live in a private bucket and are served only through the app.
- **Shared rules:** the same Zod schemas validate forms on the phone and on the server. Prices, sizes, slugs and WhatsApp numbers are normalised in one place.
- **AI pipeline:** each garment has up to three AI jobs (cutout, suggest, on_model), plus one for each extra model view. Jobs are rows in `ai_jobs`. The browser asks a route to advance a job, and the server moves it through queued, running, waiting, succeeded or failed. A reload resumes the same job. Daily limits per store and globally are enforced in the database before any paid call.
- **Providers:** each step has a mock, a real provider and an "off" switch. Selection happens in `lib/ai/index.ts`. A real provider without its key falls back to the mock and logs a warning.

## How Clothsy AI is used

Clothsy AI is used in one place: `lib/ai/clothsy.ts`, behind the on-model provider interface. The app is a client of the Clothsy try-on API (API reference: https://clothsyai.fabricvton.com/docs/api).

1. **Model photo plus garment.** The server reads one of two AI-generated model photos from `lib/ai/assets/models/` and the seller's garment photo. Both are uploaded to Clothsy. The model photo upload is reused for about 23 hours per API key.
2. **Async start and poll.** A try-on is created and returns an id. The job is stored with that id in `waiting` state. Later advances poll the id until the result is ready, and only then download it.
3. **Idempotency.** The try-on is created with an idempotency key derived from the job id, so a retry after a timeout does not start a second paid try-on.
4. **Bytes kept intact.** The result is stored exactly as Clothsy returned it. The app does not re-encode or resize AI previews, so the provenance label inside the image survives. Resized copies are made only for the original and clean-background photos.
5. **Labels.** Real AI previews are shown as "AI preview" next to the real photo. Mock previews are shown as "Mock preview, not real AI" in the interface and stamped into the pixels.
6. **Consent.** The request sets `consent: true`. This is only accurate if the model photos are AI-generated adults, not real people. See the model photo rules below.

Garments are only sent to Clothsy when the seller leaves "No model preview" unselected. Choosing "No model preview" records the on-model step as skipped and sends nothing.

## Setup from zero

You need Node.js 22 or newer, npm, and Docker (for the local Supabase stack).

```bash
git clone https://github.com/DAM2323/Vendeloizi.git vendeloizi
cd vendeloizi
npm ci
cp .env.example .env.local
npm run db:start
npx supabase status
```

`npx supabase status` prints the local API URL and the keys. Copy the value of `PUBLISHABLE_KEY` into `SUPABASE_PUBLISHABLE_KEY` in `.env.local`, and the value of `SECRET_KEY` into `SUPABASE_SECRET_KEY`. The API URL is already `http://127.0.0.1:54321`.

Apply the database schema to the local stack:

```bash
npm run db:reset
npm run dev
```

Open http://localhost:3000 in a desktop browser and switch the device toolbar to a 360 x 740 phone size. To test on a real phone, use a deployed HTTPS address: the production session cookie is only sent over HTTPS. Sign up, create a store and publish a garment. With the default mock settings the AI steps finish in a few seconds and are labelled as mock.

Optional demo data:

1. Set `SEED_DEMO_EMAIL`, `SEED_DEMO_PASSWORD` and `SEED_DEMO_WHATSAPP` in `.env.local`. The WhatsApp number must be one you control, because buyers of the demo catalogue will write to it.
2. Run `npm run db:seed`. It creates the demo seller, a store with the link `demo-store` and eight illustrated garments. It is safe to run again and it never calls an AI provider.

Stop the local stack with `npm run db:stop`.

## Environment variables

All variables are server-side. None of them starts with `NEXT_PUBLIC_`, so the browser never talks to Supabase directly. The server validates them and never prints their values.

| Variable | Purpose | Default |
|---|---|---|
| `SUPABASE_URL` | Supabase API URL | required |
| `SUPABASE_PUBLISHABLE_KEY` | Public key used by the server with the user's session | required |
| `SUPABASE_SECRET_KEY` | Server-only key for storage and AI jobs. Never expose it. | required |
| `AI_ON_MODEL_PROVIDER` | `mock`, `clothsy` or `off` | `mock` |
| `CLOTHSY_API_KEY` | Clothsy AI key | empty |
| `PAYMENTS_PROVIDER` | `mercadopago`, `mock` or `off`. Only the demo store offers payment. Unset, it is on only when the token below is set | `off` |
| `MERCADOPAGO_ACCESS_TOKEN` | Access token of a Mercado Pago **test** account | empty |
| `MERCADOPAGO_WEBHOOK_SECRET` | Secret that signs the payment notifications. Without it, the return page confirms the payment | empty |
| `AI_CUTOUT_PROVIDER` | `mock`, `u2netp` or `off` | `mock` |
| `CUTOUT_API_KEY` | Reserved for a paid cutout provider. Not needed for `u2netp`. | empty |
| `AI_VISION_PROVIDER` | `mock`, `gemini` or `off` | `mock` |
| `AI_VISION_MODEL` | Optional Gemini model override | empty |
| `VISION_API_KEY` | Gemini API key | empty |
| `AI_STORE_DAILY_LIMIT_CUTOUT`, `_SUGGEST`, `_ON_MODEL` | Per-store daily AI limits | `30`, `30`, `10` |
| `AI_GLOBAL_DAILY_LIMIT_CUTOUT`, `_SUGGEST`, `_ON_MODEL` | Global daily AI limits | `200`, `200`, `15` |
| `DEMO_STORE_SLUG` | Store opened by "Try the demo". `off` hides the button. | `urban-rack-shop` |
| `AI_DEMO_DAILY_LIMIT_ON_MODEL` | On-model previews per day for demo visitors | `3` |
| `MOCK_AI_LATENCY_MS` | Delay of each mock step | `1500` |
| `MOCK_AI_FAIL` | Comma-separated steps the mock fails on purpose (`cutout,suggest,on_model`) | empty |
| `SEED_DEMO_EMAIL`, `SEED_DEMO_PASSWORD`, `SEED_DEMO_WHATSAPP` | Demo seed only | empty |
| `SEED_ALLOW_REMOTE` | The seed refuses non-local databases unless this is set. Leave it empty. | empty |

Daily limits count by the Lima calendar day.

## Enabling Clothsy AI

Do these steps in order. Nothing is sent to Clothsy until step 4.

1. **Get a key.** Create an account with Clothsy AI and create an API key. Keep it private.
2. **Set the provider and key** in `.env.local`:
   ```
   AI_ON_MODEL_PROVIDER=clothsy
   CLOTHSY_API_KEY=<your key>
   ```
   Restart `npm run dev` (or the production server) after changing it.
3. **Check the two model photos** in `lib/ai/assets/models/`, named exactly `womenswear.jpg` and `menswear.jpg`. They are included. To use your own, replace them. Each one must be:
   - AI-generated, a clearly adult model, never a real person and never a minor.
   - Full body, facing the camera, in plain fitted clothing.
   - A JPEG under 4 MB, about 1600 px tall.

   Check that the image generator's terms allow this use. The app sends these photos with `consent: true`.
4. **Run the free smoke check.** It reads the model photos, checks the key and prints the credits left. It starts no try-on:
   ```bash
   npx tsx --env-file-if-exists=.env.local lib/ai/smoke-clothsy.ts
   ```
   The output should say both model photos are ready, the key is set and a number of credits is left. A try-on costs one credit. The script only starts one if you pass `--spend-one-credit` with a garment photo, so skip that flag until you want to spend a credit.

If a model photo is missing or invalid, the on-model step reports that it is not available and the server log names the file.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000 |
| `npm run build` | Production build |
| `npm start` | Serves the production build |
| `npm run typecheck` | Generates Next types and runs `tsc` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (`tests/unit` and `lib/**/__tests__`) |
| `npm run test:db` | Database tests against the local Supabase stack |
| `npm run test:e2e` | Playwright tests on a 360 x 740 mobile viewport, with some desktop cases, against the production build on port 3400 |
| `npm run db:start`, `db:stop`, `db:reset` | Local Supabase stack |
| `npm run db:types` | Regenerates `lib/server/database.types.ts` |
| `npm run db:seed` | Demo seller and garments |

The end-to-end suite starts two production servers: one on port 3400 with mock AI, and one on port 3401 where every AI step fails on purpose. It refuses to run unless `SUPABASE_URL` points to a local address, and it forces every provider to the mock, so it cannot spend credits. Each test creates its own seller and removes it at the end. On a new machine, install the Chromium build once with `npx playwright install chromium`, then run `npm run build` before `npm run test:e2e`.

## Deploying

The live app runs on Vercel with a hosted Supabase project. Use these steps to run your own.

**Supabase (hosted)**

1. Create a project at supabase.com and note its project reference.
2. Link the repository and apply the migrations:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
   The migration creates the tables, the policies and the private `product-images` bucket.
3. In the dashboard, under Authentication, turn off email confirmation. `supabase/config.toml` sets this for the local stack only.
4. Under Authentication, set the site URL to your Vercel address.

**Vercel**

1. Import the repository as a Next.js project.
2. Add the environment variables from the table above. Use the hosted project's URL and keys. Put `CLOTHSY_API_KEY` and `VISION_API_KEY` only if you enable those providers. Keep `SUPABASE_SECRET_KEY` as a server-only variable.
3. Deploy. The default build command is `npm run build`.

The AI advance route allows up to 60 seconds per call. Vercel's plan limits apply to that.

## Tests

- Unit: `npm test`. Covers shared rules (phone numbers, prices, sizes, slugs, schemas), result and format helpers, and the AI adapters. The Clothsy and Gemini adapters are tested against fake responses, not the live services.
- Database: `npm run test:db`. Needs the local Supabase stack. Covers row security, stock limits under concurrent sales, sales and undo, the catalogue, uploads and the AI pipeline.
- End to end: `npm run build` then `npm run test:e2e`. Covers the seller journey on a phone, the error states, the public catalogue and the AI failure path.

## Privacy and data

- We store your account email, your store data (name, link, WhatsApp number, currency), your garments, prices and stock, the sales you mark, and your garment photos.
- Photos are re-encoded on upload. That drops camera metadata, including the location where the photo was taken.
- The public store shows your store name, your published garments, their photos, prices and which sizes are available. It never shows how many pieces you have, and never shows drafts or hidden garments.
- The order button opens a chat with your WhatsApp number, so buyers can see that number.
- If you choose a model preview, the garment photo is sent to Clothsy AI. The notice in the app says Clothsy AI keeps the garment photo and the preview for 90 days and uses them to train its AI. Check Clothsy's current terms before launch. Choose "No model preview" to keep a garment away from Clothsy.
- If name suggestions are on with Gemini, a reduced copy of the garment photo is sent to Google Gemini. The notice in the app says Google may use it to improve its products. Check Google's current terms before launch.
- The app page `/privacy` explains the same points to sellers.

## Licences

- This project: MIT. See `LICENSE`.
- Fonts: Atkinson Hyperlegible Next and Protest Strike, both under the SIL Open Font License. The licence texts are in `app/fonts/`.
- Background removal weights (`lib/ai/assets/u2netp/u2netp.onnx`): U-2-Net, Apache License 2.0. The licence and notice are in `lib/ai/assets/u2netp/`.
- Dependencies keep their own licences, listed in `node_modules`.
