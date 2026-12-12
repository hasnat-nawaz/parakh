# Parakh

**A trusted inspection card for used laptops.**

> ⚠️ **All data in this project is SYNTHETIC.** Shop names, laptops and prices are made up for the demo.

## The problem

Buying a used laptop in Pakistan means trusting the seller's word. Battery health, SSD wear and hidden
scratches are invisible in an Instagram photo, so buyers ask the same questions on WhatsApp again and again,
and good shops can't prove their laptops are good.

## What Parakh does

1. **Probe**: open **Download Probe** on the website, extract the ZIP and double-click `run.bat` on the Windows laptop.
   The probe reads specs, battery health and disk health with built-in Windows tools and saves `parakh-report.json`.
   Upload that file from the shop dashboard to create a card.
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

The public site needs no login: buyers browse the catalogue and open cards. The shop admin logs in at `/admin`.

## Architecture

```
 Laptop ──probe.ps1──▶  Netlify site (React + one API function)  ◀──  Buyer's browser
                              │        │          │
                   DynamoDB ◀─┘        │          └─▶ Bedrock (chat LLM)
                   (cards, photos,     ▼
                    chat memory)   S3 (photos) ──event──▶ Lambda ──▶ Bedrock Nova Lite (vision)
                                                              └──▶ writes defects to DynamoDB
 Buyer's WhatsApp ◀──▶ bot on EC2 (whatsapp-web.js) ──▶ /api/chat
```

| Part | Tech |
| --- | --- |
| Website | React 18, Vite, Tailwind v4, React Router |
| API | One Netlify Function (`netlify/functions/api.ts` → `server/router.ts`) |
| Data | DynamoDB single table `parakh` (cards, photos, chats with TTL) |
| Photos | S3, uploaded straight from the browser with presigned URLs |
| Vision | AWS Lambda + Amazon Nova Lite on Bedrock |
| Chat | Amazon Nova Lite or Claude Haiku 4.5 on Bedrock, Sydney region (Converse API with tools `search_inventory` and `get_laptop`) |

The public probe ZIP in `web/public/downloads/` contains only the Windows launcher (`run.bat`) and probe script (`parakh-probe.ps1`).
The configured probe kit for automatic uploads, the Lambda code and the WhatsApp bot are kept outside this repository.

## Safety and trust

- The AI can be wrong. Every card says so, and the shopkeeper approves every card before it goes public.
- The condition score is calculated by fixed rules in [`shared/grading.ts`](shared/grading.ts).
- The probe reads no files, user names or passwords; only the last 4 characters of the serial are kept.
- The website never stores buyers' phone numbers (the bot sends only a hash). The bot never messages first, and chat memory expires after 24 hours.
- No secrets in git. All keys live in Netlify environment variables (see [`.env.example`](.env.example)).

## Run it locally

Needs Node.js 20 or newer.

```bash
npm install
npm run dev:mock      # everything offline: fake AWS, fake AI. Open http://localhost:5173
```

Log in at `/admin/login` with `admin` / `admin123`, then go to **Setup → Add 10 demo laptops**.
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
