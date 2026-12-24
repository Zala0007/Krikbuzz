# Krikbuzz Live

[Open the India vs Australia match centre](https://krikbuzz-live.flashy-lingo.workers.dev) · [Architecture and walkthrough](ARCHITECTURE.md)

A ten-over simulation with a hand-drawn stadium, live score, commentary, predictions and moderated chat. Tap a bar to inspect every ball of an over. Select **Go live** to follow play again. The **Scorecard** includes batting and bowling figures. **Insights** compares both innings, marks wickets on the runs chart and shows the latest three highlights.

The bell requests permission for 15 minutes of background wicket notifications. Select it again to stop. If browser push registration fails the page offers connected-tab alerts. On a supported phone, install the PWA from the browser menu and visit the scorecard once online before going offline.

Use a regular Chrome window for push. Enabling alerts sends a confirmation notification. The page checks for a delivery receipt after six seconds and keeps a WebSocket fallback for the open tab. If Chrome confirms delivery but no banner appears, check the site's notification permission, Windows notification settings for Chrome and Do not disturb. Refresh and toggle the bell off and back on to renew the subscription.

Run `node push.browser.js http://127.0.0.1:8790` with a local server on that port, or supply the public site URL. This opt-in test uses an isolated Chrome profile and real push services. It leaves the page, waits for a wicket, checks the service worker's timestamped receipt, then unsubscribes. Receipts store the time and delivery sequence locally, without the browser endpoint or notification content.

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
node studio.test.js http://127.0.0.1:8787
node fanout.js http://127.0.0.1:8787 50 12
```

Keep the server running for all checks except npm test. Pass the base URL as the first argument. Contract tests create a fan and prediction. The local chat burst expects the sixth attempt, including a blocked insult, to receive 429. Browser tests cover three widths, an offline reload, voice events and an injected service worker push event. A real push provider and device are still needed to verify end-to-end notification delivery.

The read-only fanout check waits for every socket to connect, validates each sequence, estimates clock offset using the shortest of five round trips and measures every delivery in the sample. [A public run on 24 December](https://github.com/Zala0007/Krikbuzz/actions/runs/51635514376) recorded 600 events across 50 clients, p95 of 115.5 ms and max of 145.5 ms with ±112.5 ms clock uncertainty. A separate connection saw 19 out of 400 over one second. Network paths affect these timings.

### Asking about play

Open **Ask the match** and tap **Speak**. Allow microphone access in a compatible browser. Recognition uses Indian English. A spoken question triggers automatic playback of the displayed answer using the device's speech service. Typed questions stay silent until you choose **Read aloud**. Use **Stop** or close the panel to cancel speech. Browser settings can block playback or recognition. Voice input may use the browser vendor’s online recognition service.

Try “How did Rohit perform?”, “What happened on ball 0.2?”, “What was the score after 2 overs?”, “How many runs in the last 6 balls?” or “Sharma against Hazlewood”. Stats come from the current game and can include India’s innings during the chase. The app cannot verify facts outside its recorded match. The speech test stubs recognition and playback while exercising the real HTTP query path. Run it against the local server, or pass a base URL. Screenshots are saved to the ignored screens directory.

### Publish

Run `npx wrangler login`, then `npm run deploy` in a Cloudflare account with Workers AI and SQLite Durable Objects enabled. Visit /api/matches to start the demo. Use `npx wrangler secret put ADMIN_TOKEN` for the private operator credential. Check request, inference and storage quotas before prolonged operation.

### Feature status

- Implemented the required endpoints, match-scoped sockets, ordered catch-up, over locks, adjacent scoring, chat rate limit and server-side roles. The demo is the only fixture.
- AI uses constrained commentary, question classification, fan text classification and ordering of three innings highlights. Each has a local fallback. The generated reaction arrives separately from the score. Model outages or quota limits can leave only the fallback.
- Offline scorecard, optional voice questions, Web Push and two Redis gateway replicas are implemented. The public Worker uses direct Durable Object fan-out. [The Redis integration run](https://github.com/Zala0007/Krikbuzz/actions/runs/51634859364) exercises two separate Node processes against a real Redis service.
- Limitations include a single writer, no email verification, in-memory rate windows, and replay costs for very old cursors. The frontend shows the newest 30 deliveries. Use the REST endpoint for earlier history.

### AI usage log

Codex assisted with design, the original SVG stadium, frontend, server, tests, documentation and deployment on 24 Dec 2026. Runtime inference uses Gemma 4 on Workers AI in ai.js. Stored deliveries and the scoring engine supply numeric facts. No API credentials are required in the browser. Check GET /api/ai-status for model availability.

Fonts are Manrope and Space Grotesk from Fontsource. Icons are from Lucide. Their licenses are included in public.
