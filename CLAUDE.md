# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

**Pro Dialer** — a single-operator cold-calling softphone. Next.js 15 (App
Router, TypeScript) on Vercel, calling over **SignalWire**, with a
spreadsheet-style lead CRM on **Neon Postgres** via Drizzle.

It is a real deployed app, not a static mockup:

- Production: `https://signalwiredialer.vercel.app` (deploys from `main`)
- Repo: `EfranTalukder/signalwiredialer`
- Browser calling: **JsSIP** registered to a SignalWire SIP credential over WSS
- Call control: SignalWire's **Compatibility API** (LaML/cXML — Twilio-shaped)
- DB: Neon, provisioned through Vercel Storage (`DATABASE_URL` is injected by the
  integration; it is deliberately *not* in the project's own env-var list)

> A previous version of this file described a single-`index.html` Telnyx project
> with `serve.mjs`, `screenshot.mjs` and a `brand_assets/` folder. None of that
> exists here. Ignore any such instructions if they resurface.

## Commands

```bash
npm run dev          # next dev
npm run build        # next build
npm run lint
npm run db:push      # drizzle-kit push
npm run db:studio
```

`npm ci` currently fails — `package-lock.json` has drifted from `package.json`
(a transitive `picomatch` bump). Vercel uses `npm install`, so deploys are
unaffected. Run `npm install` to resync if you need `npm ci`.

There is **no local dev server script and no screenshot tooling**. To see the
app, run `npm run dev` and open `http://localhost:3000`.

## How a call actually works

This is the part most likely to be broken by a well-meaning edit. Read it before
touching anything in `SignalWireProvider.tsx`, `/api/calls/*` or the webhook.

**Outbound is originated by the server, not the browser.**

1. Browser `startCall()` → `POST /api/calls/start`.
2. That route validates the caller ID against the `numbers` table, then asks
   SignalWire's REST API to place a call **to the agent's own SIP endpoint**
   (`To=sip:cold-caller@…`, `From=<chosen caller ID>`), handing it a LaML URL
   carrying `leg=bridge&row=&dest=&cid=`.
3. SignalWire rings the browser. The provider recognises the leg as its own —
   **by matching the INVITE's From against the caller ID it requested** — and
   auto-answers it.
4. SignalWire fetches the LaML URL; the webhook returns
   `<Dial callerId="…"><Number>…</Number></Dial>` and the destination is dialled.

Inbound is unchanged: a DID pointed at the webhook responds with
`<Dial><Sip>sip:cold-caller@…</Sip></Dial>`.

### Two things that will silently break calling

**1. Do not put the caller ID in the SIP address.** The original port tunnelled
it through the dialled user-part as `sip:{dest}~{callerId}@{domain}`. SignalWire
accepted the INVITE, the webhook returned correct LaML, and the cXML call then
died 3 ms after answering with no PSTN leg and nothing reported back to the
browser. A raw SIP INVITE has nowhere to carry a caller ID — that is *why* the
server originates the call.

**2. Do not construct the JsSIP UA without ICE servers.** Without STUN, WebRTC
only gathers private host candidates (`c=IN IP4 192.168.x.x`) and SignalWire —
on a public IP — kills the call ~96 ms after the 200 OK with
`BYE ... Reason: Q.850;cause=88;text="INCOMPATIBLE_DESTINATION"`. ICE servers are
served by `/api/signalwire/credentials` and applied as `pcConfig` on **every**
`answer()`, inbound and outbound.

### Webhook branch routing

`/api/signalwire/webhook` routes on a `leg` query param, never on string-matching
`To`/`From`:

| `leg` | Meaning |
|---|---|
| `bridge` | agent answered → return `<Dial>` to the destination |
| `dialend` | the `<Dial>` finished → **authoritative** for status/duration/answeredAt |
| `recording` | recording ready |
| `status` | agent-leg StatusCallback → safety net only, must never overwrite a terminal status |
| *(none)* | inbound PSTN, or a softphone on the same credential dialling out |

`answeredAt` must mean **the destination answered**, not the agent's browser
auto-answering (which is instant and unconditional). Everything downstream —
connect rate, number health, talk time — keys off it.

The `catch` must never return a bare `<Response/>`: to SignalWire that means
"hang up", and it leaves no trace of why.

## Environment

```
DATABASE_URL                      # injected by the Vercel Neon integration
APP_PASSWORD, SESSION_SECRET      # single-user cookie auth (jose)
SIGNALWIRE_PROJECT_ID / _API_TOKEN / _SPACE_URL
SIGNALWIRE_SIP_USERNAME / _PASSWORD / _DOMAIN
NEXT_PUBLIC_SIGNALWIRE_CALLER_ID
NEXT_PUBLIC_APP_URL               # MUST be publicly reachable; localhost is rejected
SIGNALWIRE_TURN_URL / _USERNAME / _PASSWORD   # optional, symmetric NAT only
```

`NEXT_PUBLIC_APP_URL` is every SignalWire callback's base. It is set for
Production **and** Preview as one value, so a preview deployment's callbacks hit
production — preview is not a valid place to test calling.

## Debugging

- **`GET /api/signalwire/health`** — read-only preflight, places no call. Env,
  callback reachability, REST auth, ICE/TURN, numbers, settings table.
- **`GET /api/migrate`** — idempotent schema creation.
- **`localStorage.debug = 'JsSIP:*'`** then reload — logs every SIP message
  verbatim. Remove the key when done.
- **SignalWire → Logs → Voice** — expand *Details* on "Processed LāML Webhook"
  to see the exact XML returned. A healthy outbound call is **two** segments
  (Outbound API + Outbound Dial), both `Completed`.
- Call failures surface in the UI via `CallErrorToast`; `startCall` publishes the
  reason centrally, so callers only need `console.error`.

## Layout

```
src/
  app/
    (app)/          dialer, leads, callbacks, recordings, settings, dashboard
    api/
      calls/        list + disposition, start/, cancel/
      signalwire/   webhook/, credentials/, health/
      leads/ numbers/ columns/ settings/ stats/ migrate/
    login/
  components/       SignalWireProvider (JsSIP UA + call state), CallOverlay,
                    DispositionModal, LeadsGrid, CallErrorToast, …
  db/               schema.ts (Drizzle), index.ts (Neon)
  lib/              auth.ts, signalwire-server.ts, signalwire-store.ts (zustand)
  middleware.ts     auth guard; /api/signalwire/webhook is public by necessity
```

## Frontend conventions

Tailwind with CSS-variable tokens (`tailwind.config.ts`), dark mode via `class`.

- Colors: `bg`, `surface`, `elevated`, `border`, `muted`, `text`, plus
  `accent` (#e25822), `success`, `danger`, `warning`. **Use the tokens, never
  raw Tailwind palette colors** — no `blue-600`, no `indigo-500`.
- Component classes in `globals.css`: `.card`, `.btn` / `.btn-primary` /
  `.btn-ghost` / `.btn-outline`, `.input`.
- Shadows `shadow-card` / `shadow-card-hover` / `shadow-glow`; animations
  `animate-fade-in` / `animate-slide-up`; easing `ease-premium` / `ease-bounce`.
- Fonts: Geist (sans) and Geist Mono.
- Mobile-first — this is used one-handed on a phone. Keep dialpad targets large.
- Animate `transform`/`opacity` only. Never `transition-all`.

## Working on this repo

- Match existing patterns; read the surrounding file before adding to it.
- Don't commit Windows CRLF churn. Several files re-write themselves entirely
  under a Windows editor; check `git diff --stat` before committing and restore
  line-ending-only changes with `git show HEAD:<path> > <path>`.
- Verify with `npx tsc --noEmit` and `npx next build` before claiming done.
- **Never place test calls to real US numbers.** The owner's own Vapi number
  (`+1 276 218 4113`, an AI that auto-answers) is the safe target — hang up
  immediately. Nothing in this repo should risk the SignalWire account's
  standing.
