# Krikbuzz Live

[Open the India vs Australia match centre](https://krikbuzz-live.flashy-lingo.workers.dev) · [Architecture and walkthrough](ARCHITECTURE.md)

A ten-over simulation with a hand-drawn stadium, live score, wickets, commentary, over predictions, leaderboard and moderated chat. Ask about the leading scorer, striker, target or current run rate. The bell enables wicket alerts while the page stays connected. Voice input depends on browser speech recognition.

## Run locally

Install Node 22 and Chrome. Run these commands in the repository root.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:8787. The first match request starts the persistent alarm. The local config uses Wrangler's local SQLite storage and deterministic fallbacks without inference. The production config uses Workers AI. To exercise production bindings, sign in with Wrangler and use a separate Worker name for development.

### Test logins

Select Sign in → Create an account. Use a fresh address such as fan42@example.test and a unique password of at least six characters. Sign out from the account menu and sign back in with the same credentials. There are no shared privileged logins. To test admin simulation locally, copy .env.example to .dev.vars and set ADMIN_TOKEN to a random secret. Use it as a bearer token only on POST /api/matches/demo/simulate. A fan receives 403. Production admin access is disabled until configured.

### Checks

```sh
npm test
node contract.js
node browser.js
node voice.test.js
```

Keep the local server running for the last two. Both scripts accept a base URL as their first argument. Contract tests create an actual fan and prediction. The local chat burst sends four messages and expects the sixth attempt including a blocked insult to receive 429. The WebSocket check opens 50 sockets, verifies continuity and compares replay with REST. It estimates clock offset using the lowest round trip of five samples. Browser checks use a fresh Chrome context, three widths and an offline reload.

### Asking about play

Open **Ask the match** and tap **Speak**. Allow microphone access in a compatible browser. Recognition uses Indian English. A spoken question triggers automatic playback of the displayed answer using the device's speech service. Typed questions stay silent until you choose **Read aloud**. Use **Stop** or close the panel to cancel speech. Browser settings can block playback or recognition. Voice input may use the browser vendor’s online recognition service.

Try “How did Rohit perform?”, “What happened on ball 0.2?”, “What was the score after 2 overs?”, “How many runs in the last 6 balls?” or “Sharma against Hazlewood”. Stats come from the current game and can include India’s innings during the chase. The app cannot verify facts outside its recorded match. The speech test stubs recognition and playback while exercising the real HTTP query path. Run it against the local server, or pass a base URL. Screenshots are saved to the ignored screens directory.

### Publish

Run `npx wrangler login`, then `npm run deploy` in a Cloudflare account with Workers AI and SQLite Durable Objects enabled. Visit /api/matches to start the demo. Use `npx wrangler secret put ADMIN_TOKEN` if required. Check the account's request, inference and storage quotas before prolonged operation. The preview URL requires its owner to claim the temporary account for continued access.

### Feature status

- Implemented the required endpoints, match-scoped sockets, ordered catch-up, over locks, adjacent scoring, chat rate limit and server-side roles. The demo is the only fixture.
- AI uses constrained commentary, question classification, fan text classification and ordering of three innings highlights. Each has a local fallback. The generated reaction arrives separately from the score. Model outages or quota limits can leave only the fallback.
- Offline last scorecard, optional voice questions and connected-page notifications are included. No background push subscription or Redis cluster.
- Limitations include a single writer, no email verification, in-memory rate windows, and replay costs for very old cursors. The frontend shows the newest 30 deliveries. Use the REST endpoint for earlier history.

### AI usage log

Codex assisted with design, the original SVG stadium, frontend, server, tests, documentation and deployment on 24 Dec 2026. Runtime inference uses Gemma 4 on Workers AI in ai.js. Stored deliveries and the scoring engine supply numeric facts. No API credentials are required in the browser. Check GET /api/ai-status for model availability.

Fonts are Manrope and Space Grotesk from Fontsource. Icons are from Lucide. Their licenses are included in public.
