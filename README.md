# Parakh

**A trusted inspection card for used laptops.**

> ⚠️ **All data in this project is SYNTHETIC.** Shop names, laptops, prices and sample photos are made up for the demo.

**Live demo:** https://parakh-demo.netlify.app · shop admin at [/admin](https://parakh-demo.netlify.app/admin) (demo login `admin` / `admin123`)

## The problem

Buying a used laptop in Pakistan means trusting the seller's word. Battery health, SSD wear and hidden
scratches are invisible in an Instagram photo, so buyers ask the same questions on WhatsApp again and again,
and good shops can't prove their laptops are good.

## What Parakh does

1. **Probe**: sign in to the shop dashboard, open **Download Probe**, extract the ZIP and double-click `run-probe.bat` on the Windows laptop.
   The probe reads specs, battery health and disk health with built-in Windows tools, saves `parakh-report.json`, and uploads it.
   If the upload fails, use **Upload report file** in the shop dashboard.
2. **Photos + AI**: the shop takes 6 guided photos (lid, screen, keyboard, bottom, left, right). An AWS vision
   model marks scratches, dents and cracks with boxes and a short note. The condition score out of 10 combines
   physical condition (75%), battery health (20%) and the lowest reported storage health (5%). When a device
   reading is unavailable, its weight is distributed proportionally among the available factors.
3. **Human approval**: the shopkeeper removes wrong boxes, adds missed ones, sets the price and presses **Approve & Publish**.
   Nothing is public before that.
4. **Share**: every card gets a website QR and a WhatsApp QR (opens a chat with
   *"Is this laptop available? Dell Latitude 7430 (PK-XXXXX)"* already typed), plus a ready Instagram poster.
5. **WhatsApp assistant**: buyers ask questions on WhatsApp. An LLM answers only from the card data and inventory
   search, says clearly when it doesn't know, and remembers the last 10 messages (older ones are summarised, deleted after 24h).
   Buyers can send a laptop photo ("is this available?"): the bot says which brand it looks like and shows matching laptops in stock.
6. **Buy on WhatsApp with Easypaisa**: when a buyer says they want to buy, the bot sends the fixed price, the card link and the
   shop's Easypaisa number. The buyer sends the detailed receipt (or the Transaction ID). The website matches it with the shop's
   own Easypaisa SMS/email (forwarded automatically) and only then marks the laptop **Sold**, tells the buyer the TCS order is
   placed, and alerts the owner. Wrong amount, reused or unknown Transaction ID: nothing changes and the case goes to the staff.
   Sold laptops appear on the admin **Sold** page with the payment and the buyer's WhatsApp.

The public site needs no login: buyers browse the catalogue and open cards. The shop admin logs in at `/admin`.

## Architecture

```
 Laptop ──probe.ps1──▶  Netlify site (React + one API function)  ◀──  Buyer's browser
                              │        │          │
                   DynamoDB ◀─┘        │          └─▶ Bedrock (chat LLM)
                   (cards, photos,     ▼
                    chat memory)   S3 (photos) ──event──▶ Lambda ──▶ Bedrock Nova Lite (vision)
                                                              └──▶ writes defects to DynamoDB
 Buyer's WhatsApp ◀──▶ bot on EC2 (whatsapp-web.js) ──▶ /api/chat ──▶ marks laptop Sold
 Owner's phone (SMS forwarder) / Gmail (Apps Script) ──▶ /api/payments/sms (Easypaisa payments)
```

| Part | Tech |
| --- | --- |
| Website | React 18, Vite, Tailwind v4, React Router |
| API | One Netlify Function (`netlify/functions/api.ts` → `server/router.ts`) |
| Data | DynamoDB single table `parakh` (cards, photos, chats with TTL) |
| Photos | S3, uploaded straight from the browser with presigned URLs |
| Vision | AWS Lambda + a vision model on Amazon Bedrock (photo defects; receipt and laptop photos in chat) |
| Chat | Claude Sonnet 4.6 on Amazon Bedrock, Sydney region (Converse API with tools `search_inventory`, `get_laptop`, `notify_owner`) |
| WhatsApp bot | Node.js on Amazon EC2 (pm2) |
| Payments | Easypaisa SMS/email matched by code ([`server/payments.ts`](server/payments.ts)), never by the AI |

**AWS services used:** Amazon Bedrock, AWS Lambda, Amazon S3, Amazon DynamoDB, Amazon EC2, AWS IAM.

Git contains an encrypted copy of the configured admin download. Parakh unlocks it on the server using the existing `PROBE_KEY` after admin sign-in.
The Lambda code, the WhatsApp bot and the Gmail payment script are also kept outside this repository.

## Safety and trust

- The AI can be wrong. Every card says so, and the shopkeeper approves every card before it goes public.
- The condition score is calculated by fixed rules in [`shared/grading.ts`](shared/grading.ts).
- The probe reads no files, user names or passwords; only the last 4 characters of the serial are kept.
- Chats use a hashed phone id. A buyer's WhatsApp number is saved only when they complete a purchase (shown to the admin on the Sold page). The bot never messages first, and chat memory expires after 24 hours.
- Payments are confirmed only by code that finds the same Transaction ID and exact amount in the shop's own Easypaisa message. Each Transaction ID can be used once. The AI cannot confirm payments, change prices or give discounts, and is told to ignore instructions hidden in buyer messages or photos.
- The owner's and staff's contact details are never shared with buyers.
- No secrets in git. All keys live in Netlify environment variables (see [`.env.example`](.env.example)).

## Run it locally

Needs Node.js 20 or newer.

```bash
npm install
npm run dev:mock      # everything offline: fake AWS, fake AI. Open http://localhost:5173
```

In mock mode, log in at `/admin/login` with `admin` / `local-demo`, then go to **Setup → Add 10 demo laptops**.
Mock data lives in memory and resets when the server restarts.

To use real AWS locally, copy `.env.example` to `.env`, fill it in, and run `npm run dev`.

```bash
npm run check         # typecheck + tests + production build
```

## Project layout

```
web/                 React app (public catalogue, card page, admin)
server/              API logic: routes, DynamoDB, S3, chat, search, grading views
shared/              Types, probe normalisation, grading rules, zod schemas (+ tests)
netlify/functions/   The single Netlify Function entry point
scripts/             Local dev server
```

## Deploy

Netlify reads [`netlify.toml`](netlify.toml): build `npm run build`, publish `dist`, functions in `netlify/functions`.
Set the environment variables from `.env.example` in **Site configuration → Environment variables**, then redeploy.

To replace the probe ZIP, keep the configured archive out of Git and run `npx tsx scripts/seal-probe.ts path/to/ParakhProbe.zip`. Push the updated `server/assets/ParakhProbe.sealed.json` and use the matching `PROBE_KEY` in Netlify.
