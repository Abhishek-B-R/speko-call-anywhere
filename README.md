# Call Anywhere

An AI that phones a business abroad in the local language for you. Type what you want in English, pick a place on the map, and watch the call happen live: the shop's words in Japanese (or Korean, Spanish, Hindi…) with the English under each line. You get a receipt when it hangs up.

Built on [Speko](https://speko.com), which routes each call to the best speech-to-text, language model and voice for that language, with live failover.

## How a call works

```
Google Places ──► checks ──► Speko phone call ──► live transcript ──► webhook ──► receipt
 (real business    (open now,   (POST /v1/sessions/   (polled every       (outcome,    (shareable
  numbers only)     limits,      phone, fixed agent    1.5 s, translated   cost, opt-   card + OG
                    screening)   prompt)               line by line)       out)         image)
```

1. **Pick a place.** Numbers only ever come from Google Places, never typed by a user.
2. **Say what you want.** The request is screened by a model (bookings and normal customer questions only) and rewritten into a short neutral task. Only that task reaches the phone agent.
3. **The call.** The agent opens by saying it's an AI and that the call is transcribed, asks one short question at a time, and switches to simple English if the business asks. You can add instructions mid-call, up to five.
4. **The receipt.** Outcome, details, duration, and which models Speko picked. Booked something? One tap places a second call to cancel it.

## Guards

Calls go to real businesses, so the limits are strict:

- Places only: restaurants, cafes, hotels, salons, shops, museums. Never hospitals, police, schools, government or places of worship.
- Only places that are open right now. No US or Canada numbers. Countries capped at $0.15/min telephony.
- One call per person per day, three in total. One call per person per business. Three calls per business per day.
- 2 minutes for questions, 3 for bookings, with a polite wrap-up 15 seconds before the end.
- If a business says it doesn't want AI calls, the number is blocked for good.
- A daily spend cap, a kill switch, and an admin page with live calls and an End button.
- Transcripts are deleted after 30 days. Audio is not recorded.

## Stack

Next.js 16, React 19, Tailwind 4, `@spekoai/sdk`, Auth.js (Google), Drizzle on Neon Postgres, Google Places API (New). Tests run on PGlite with `bun test`.

## Run it

```bash
cp .env.example .env.local   # fill in the keys
bun install
bunx drizzle-kit migrate
bun dev
```

```bash
bun test
```

## License

MIT
