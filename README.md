# Pro Dialer

A cold-calling softphone that fixes Zoiper Free's biggest limitation: **multiple SignalWire numbers at the same time**, with per-call number picking, recording, and a built-in spreadsheet-style CRM.

- Web app (Next.js on Vercel)
- Browser calling via [JsSIP](https://jssip.net) registered directly against a SignalWire SIP Endpoint over WebSockets (no proprietary vendor SDK)
- SignalWire's Compatibility API (LaML — Twilio-compatible) for server-side call control, caller-ID override, and recording
- Neon Postgres for leads / call history / recordings metadata
- SignalWire hosts the recordings — we just store a reference and proxy playback through the REST API

---

## How the multi-number trick works

You register **one** SIP Endpoint (the credential you already have: `cold-caller`). For each outbound call, the browser tunnels the desired caller ID through the dialed SIP address as `sip:{destination}~{callerId}@{domain}` (SIP has no other place to carry it on a raw INVITE). The webhook splits that apart and responds with LaML:

```xml
<Dial callerId="+1..." record="record-from-answer-dual">
  <Number>+1...</Number>
</Dial>
```

so the callee sees whichever of your DIDs you picked, no matter which one you're registered as. For inbound, every DID you point at the webhook rings the same SIP Endpoint (the browser). This is exactly what Zoiper Free blocks (its free tier locks you to one registration per number) — we bypass it the same way the old Telnyx version did, just using SignalWire's LaML `<Dial>` verb instead of a manual Call Control bridge.

---

## One-time setup

### 1. SignalWire

You already have a SIP Endpoint (`cold-caller@efran-05abfe3ed352.sip.signalwire.com`, caller ID `+1 (830) 301-0130`). To finish wiring it up:

1. **Get your REST API credentials** — SignalWire Dashboard → your Space → **API** (left sidebar) → **REST API**. Copy:
   - **Project ID** → `SIGNALWIRE_PROJECT_ID`
   - **API Token** (create one if you don't have it, `PT...`) → `SIGNALWIRE_API_TOKEN`
   - **Space URL** (shown at the top, e.g. `efran-05abfe3ed352.signalwire.com`) → `SIGNALWIRE_SPACE_URL`
2. **Point the SIP Endpoint at the webhook** — Dashboard → **Voice** → **SIP Endpoints** → `cold-caller` → **Calling** tab → set **Handle Calls Using** to **LaML Webhooks**, and paste the webhook URL (you'll get this from the app's Settings page after deploying, or it's `https://your-app.vercel.app/api/signalwire/webhook`). Method: `POST`.
3. **Add your numbers** — Dashboard → **Phone Numbers**. Each DID you want to use as a "From" number needs to either be purchased through SignalWire or added under **Verified Caller IDs**, otherwise `<Dial callerId="...">` will reject it. For each number you own, also set **Handle Calls Using** → **LaML Webhooks** → same webhook URL, so inbound calls ring the browser.
4. **Caller ID / password rotation** — the SIP password and API token were shared in this chat session. Treat them as exposed: rotate the SIP Endpoint password and regenerate the API token from the dashboard once everything else works, then update the env vars below with the new values.

### 2. Neon database

The project already has a Neon Postgres database provisioned through Vercel's Storage marketplace (that's what `DATABASE_URL` in `.env.local` points to). If you ever need a fresh one, or for a new deployment:

1. In your Vercel project dashboard → **Storage** tab → **Create Database** → choose **Neon** → **Continue** → **Create**.
2. Vercel automatically creates the database and injects `DATABASE_URL` into your project's environment variables — no separate Neon account signup needed.
3. (Alternative: sign up directly at [neon.tech](https://neon.tech), create a project, and copy the connection string yourself into `DATABASE_URL`. Only do this if you want the database to live outside your Vercel account.)

### 3. Vercel deployment

This repo is already linked to a Vercel project (`dialerpro`) and a GitHub remote (`EfranTalukder/signalwiredialer`). To ship this SignalWire conversion:

1. Commit and push this branch — Vercel auto-deploys on push if the GitHub integration is connected (check **Deployments** in the Vercel dashboard).
2. Project → **Settings** → **Environment Variables** — remove the old `TELNYX_*` keys and add:

   | Key | Value |
   |---|---|
   | `SIGNALWIRE_PROJECT_ID` | from SignalWire → API → REST API |
   | `SIGNALWIRE_API_TOKEN` | from SignalWire → API → REST API |
   | `SIGNALWIRE_SPACE_URL` | e.g. `efran-05abfe3ed352.signalwire.com` |
   | `SIGNALWIRE_SIP_USERNAME` | `cold-caller` |
   | `SIGNALWIRE_SIP_PASSWORD` | your SIP Endpoint password |
   | `SIGNALWIRE_SIP_DOMAIN` | `efran-05abfe3ed352.sip.signalwire.com` |
   | `NEXT_PUBLIC_SIGNALWIRE_CALLER_ID` | `+18303010130` |
   | `NEXT_PUBLIC_APP_URL` | `https://your-app.vercel.app` |

   (`DATABASE_URL`, `APP_PASSWORD`, `SESSION_SECRET` should already be set from the original setup — leave them as-is.)
3. Redeploy: **Deployments** → `…` on the latest → **Redeploy**.

If you're setting this up as a brand-new project instead of updating the existing one: `vercel.com` → **Add New** → **Project** → import the GitHub repo → Framework auto-detects as Next.js → **Deploy** (first build will fail until env vars are set, that's expected) → follow steps 2–3 above.

### 4. Apply the database schema change

The `calls`/`recordings` tables had Telnyx-specific columns (`telnyx_call_control_id`, etc.) renamed to SignalWire equivalents (`signalwire_call_sid`, etc.). Apply that:

```bash
npx vercel link          # if not already linked
npx vercel env pull .env.local
npm install
npm run db:push          # drizzle-kit will prompt about the renamed columns — accept the rename
```

`db:push` may ask whether to rename or drop+recreate each changed column — renaming is safe and keeps existing call history; dropping just loses the old Telnyx reference IDs (harmless, they're meaningless post-migration) but keeps everything else (leads, dispositions, recording URLs).

### 5. Add your numbers in the app

1. Open the deployed URL, log in with `APP_PASSWORD`.
2. **Settings** → add each of your SignalWire DIDs in E.164 format (`+14155551234`) with an optional label. Remember: each must be a verified/purchased Caller ID in your SignalWire project (step 1.3 above).
3. **Settings** → copy the **Webhook URL**, paste it into the SIP Endpoint's Calling config and each phone number's Calling config in SignalWire (step 1.2–1.3).

### 6. Make a test call

1. **Dialer** page → wait for the status dot to turn green (Registered).
2. Pick a "From" number from the dropdown.
3. Type a destination → hit **Call**.
4. After hangup, go to **Recordings** — the call should appear within a few seconds; the recording shows up within ~30s once SignalWire finishes processing it.

If the call doesn't route: check the Vercel function logs for `/api/signalwire/webhook` — the route logs the raw payload on error, which will show you exactly what SignalWire is sending and whether it's hitting the outbound (agent-dialing) or inbound branch.

---

## Local development

```bash
cp .env.example .env.local      # fill in values
npm install
npm run db:push
npm run dev
```

Open `http://localhost:3000`. For webhooks during local dev, use `ngrok http 3000` and paste the ngrok URL into SignalWire's SIP Endpoint / Phone Number "Handle Calls Using" webhook fields.

---

## Project structure

```
src/
  app/
    (app)/                     # authed pages
      dialer/                  # number-picker + keypad
      leads/                   # spreadsheet CRM
      recordings/              # call history + playback
      settings/                # add numbers, see webhook URL
    api/
      signalwire/
        webhook/               # LaML webhook — call routing, caller ID, recording
        credentials/           # serves SIP creds to authed client
      leads/                   # CRUD + import
      calls/                   # log + disposition
      columns/                 # custom CRM columns
      numbers/                 # your DIDs
      auth/logout/
    login/                     # password login
  components/
    SignalWireProvider.tsx     # JsSIP UA singleton + active-call state
    CallOverlay.tsx            # floating in-call controls
    Dialpad.tsx
    NumberPicker.tsx
    LeadsGrid.tsx               # editable Google-Sheets-style grid
    Nav.tsx
  db/
    schema.ts                  # Drizzle tables
    index.ts                   # Neon connection
  lib/
    auth.ts                    # cookie sessions (jose)
    signalwire-server.ts        # REST client + auth helpers
    signalwire-store.ts         # zustand store (client)
    utils.ts                   # formatters, E.164 helpers
  types/
    signalwire-compatibility-api.d.ts  # ambient types (package's own .d.ts isn't resolvable under "exports")
  middleware.ts                # auth guard
```

---

## Known limitations of the SignalWire port

- **Call-answered tracking is coarser** than the old Telnyx version. Telnyx's Call Control API fired a distinct `call.answered` webhook event; SignalWire's LaML `<Dial>` only gives us a start (webhook hit) and an end (`action` callback with `DialCallStatus`/`DialCallDuration`). The app infers "answered" from whether the dial completed successfully rather than getting a live mid-call event.
- **Caller ID tunneling via the dialed address** (`destination~callerId`) is a workaround for SIP having no standard place to carry a "pick this caller ID" instruction on a raw INVITE from a browser softphone. It's fully under this app's control end-to-end (both sides of the "~" are written and parsed by this codebase), but hasn't been battle-tested against SignalWire's SIP routing for edge cases like numbers containing unusual characters.
- **Outbound-from-SIP-Endpoint webhook routing** (i.e., whether SignalWire hits your LaML webhook for calls the *browser* places, not just calls arriving *at* the endpoint) should be verified with one real test call after deployment — check Vercel's function logs for `/api/signalwire/webhook` to confirm the payload looks like what this route expects.

---

## What's next (planned, not in v1)

- **Mobile app** — React Native + Expo, sharing this same backend.
- **Per-call disposition prompt** after every hangup.
- **Auto-rotation rules** (round-robin / least-used-today / area-code-match).
- **Power dialer mode** — select N leads, auto-advance after each disposition.
- **Transcription + search**.

---

## Costs (solo use)

- Vercel Hobby: **$0**
- Neon Free (0.5 GB): **$0**
- GitHub: **$0**
- SignalWire: pay-as-you-go per-minute + **$0.0025/min** recording (check current pricing in your dashboard)
