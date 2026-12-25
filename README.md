<div align="center">

<img src="public/mark.svg" width="64" alt="">

# Krikbuzz Live

**India vs Australia · A continuous T10 simulation on Cloudflare**

[**Watch the match ↗**](https://krikbuzz-live.flashy-lingo.workers.dev) · [Explore the architecture](ARCHITECTURE.md) · [See the measurements](#performance) · [Run locally](#run-locally)

[![Integration checks](https://github.com/Zala0007/Krikbuzz/actions/workflows/verify.yml/badge.svg)](https://github.com/Zala0007/Krikbuzz/actions/workflows/verify.yml)

</div>

[![Live chase with the stadium scoreboard, current over, prediction buckets and fan chat](docs/images/match.png)](https://krikbuzz-live.flashy-lingo.workers.dev)

**Miss an over on the train?** Reconnect to recover every delivery, tap the over to inspect it, or ask “What happened in over one?” The scorecard, commentary and spoken answer all use the same delivery history.

## A minute in the stands

1. **Watch as a guest.** Open the [live match](https://krikbuzz-live.flashy-lingo.workers.dev) in two windows. Compare the score, striker and last ball. The simulator targets one delivery every 2.3 seconds.
2. **Rewind one over.** Select a bar, inspect the ball chips, then choose **Go live**. Filter commentary to boundaries or wickets.
3. **Make a call.** Create a fan account, pick the runs for the next over and follow the leaderboard. Send a reaction in the other window while signed in.
4. **Ask your own question.** Try “Who is the top scorer?” followed by “How many fours did he hit?” Check the batting card. Ask about tomorrow’s weather to see the refusal.
5. **Lose the network.** After the first online load, disconnect for ten seconds. Reconnect and watch the missing balls arrive in order.

<p align="center">
  <img width="30%" src="docs/images/phone.png" alt="Phone match centre with bottom navigation">
  <img width="30%" src="docs/images/phone-ask.png" alt="Spoken question controls and a top scorer answer">
  <img width="30%" src="docs/images/offline.png" alt="Offline reload with the last saved score and disabled prediction controls">
</p>

*Live match · Ask the match · Offline score*. All screenshots come from the hosted portal at different points in play. Phone views use a 390-pixel browser viewport. Fan names and chat content are blurred for privacy.

## Inside the portal

| Inspect an over | Follow a chase |
| --- | --- |
| ![Over totals, wicket markers and individual deliveries](docs/images/over.png) | ![Cumulative runs with wicket markers and an innings recap](docs/images/insights.png) |
| Select an over to see who bowled it and how the runs came. | Compare both innings, inspect each fall of wicket and read three highlights. |

<details>
<summary><strong>Open the gallery</strong> · Scorecard, commentary, questions, accounts and rankings</summary>

| Batting and bowling | Ask the match |
| --- | --- |
| ![Player totals, strike rates, extras and economy](docs/images/card.png) | ![An over breakdown with extras, dots and a read aloud control](docs/images/ask.png) |
| **Boundaries filter** | **All-innings leaderboard** |
| ![Commentary filtered to fours and sixes](docs/images/boundaries.png) | ![Ranked fans with cumulative points](docs/images/leaders.png) |

[Create a fan account](docs/images/signup.png) · [Full desktop chase view](docs/images/chase.png)

</details>

## Feature coverage

| Area | What works | Where to check |
| --- | --- | --- |
| M1 · Identity | Signup, login, logout, seven-day bearer sessions and server-side fan and admin permissions | [Auth and routes](server.js) |
| M2 · Scoring | Persistent sequence, extras, legal overs, run rate, batting, bowling, chase target and automatic restart | [Scoring engine](game.js) |
| M3 · Live delivery | WebSocket broadcast, cursor recovery, gap detection and paged history | [Replay](stream.js) · [50-client test](fanout.js) |
| M4 · Predictions | One pick per fan per over. First delivery locks it. Exact picks earn 10 points, adjacent picks earn 3, others earn 0. Rankings span innings. | [API checks](contract.js) |
| M5 · Chat | Live fan messages, reactions, five attempts per ten seconds, abuse rejection with HTTP 422 | [Moderation](ai.js) |
| M6 · AI | Immediate factual commentary, asynchronous reactions and free-form questions answered from recorded play | [Question engine](questions.js) |
| M7 · Mobile UX | Responsive navigation, connection and empty states, keyboard controls and accessible labels | [UI](public/index.html) · [Browser checks](browser.js) |
| G1 · Redis | Two gateway processes tested with Redis in CI. The hosted demo uses direct Durable Object fan-out. | [Replication test](scale/verify.js) |
| G2 · Recap | Three computed innings highlights with AI ordering and a deterministic fallback | [Inference](ai.js) |
| Bonus · Push | Fifteen minutes of opt-in wicket alerts with background Web Push on supported devices | [Real push test](push.browser.js) |
| Bonus · Offline | Installable PWA with a cached shell and last saved scorecard | [Service worker](public/sw.js) |
| Bonus · Voice | Speak a question and hear the displayed answer automatically. Typed replies offer **Read aloud**. | [Voice checks](voice.test.js) |

### Voice, notifications and offline use

**Voice** uses Indian English recognition. Allow microphone access in a compatible browser. Recognition may send audio to the browser vendor. Choose **Stop** or close the panel to cancel playback. Try “What was the score after two overs?” or “Sharma against Hazlewood” once those events exist. The service can only answer questions supported by the current game.

**Wicket alerts** work best in a regular Chrome window. Tap the bell, grant permission and look for a confirmation. Tap again to stop. If registration fails, keep the match open for connected-tab alerts. If a receipt arrives without a visible banner, check Chrome’s site permission, Windows notifications for Google Chrome and Do not disturb. Renew after 15 minutes.

**Offline scorecard** requires a first online visit. Open the scorecard, install from the browser menu if supported, then reload offline. The offline label marks saved data. Resume online for current scores and submissions.

## How the modules connect

```mermaid
flowchart TD
  Fan["Fan · browser or installed PWA"] <-->|"HTTPS and WebSocket"| Edge["Cloudflare Worker"]
  Edge --> Assets["HTML · CSS · JS · stadium"]
  Edge <-->|"matchId = demo"| Match["Match Durable Object"]
  Alarm["Simulator · 2.3 s target"] --> Match
  Match <-->|"commit and replay"| DB[("SQLite · deliveries and fan data")]
  Match <-->|"bounded tasks"| AI["Workers AI · Gemma"]
  Match --> Push["Web Push"]
  Push --> SW["Browser service worker"]
  SW --> Fan
  classDef core fill:#342585,stroke:#6855ff,color:#fff
  class Edge,Match core
```

See the [architecture guide](ARCHITECTURE.md) for the reconnect sequence, data model, API, AI safeguards, Redis topology and capacity limits.

## Performance

![Worker CPU p50 0.735 ms and p99 2.504 ms. Separate WebSocket sample p95 72.5 ms and maximum 151.5 ms](docs/images/performance.svg)

### Cloudflare Analytics · 24 hours

From **24 Dec 2026 09:00 UTC** through **25 Dec 2026 09:00 UTC**, end exclusive. The query filters both datasets to `krikbuzz-live`. These are historical aggregates including test traffic.

| Cloudflare dataset | Requests | Errors | Other measurements |
| --- | ---: | ---: | --- |
| Worker | 979 | 11 | 972 subrequests · CPU p50 0.735 ms · p99 2.504 ms |
| Durable Objects | 34,199 | 483 | Includes internal work by the match object |

All 11 Worker errors appear in the hour starting 12:00 UTC on 24 Dec. The aggregates do not identify the causes of either set of errors. The two datasets count different work and can overlap. Adding them would overstate visitor traffic. CPU time excludes time spent waiting for network I/O.

[Sanitized Cloudflare response](docs/cloudflare.json) · [GraphQL query](docs/metrics.graphql) · [Cloudflare metrics guide](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/)

### WebSocket delivery · public endpoint

| Run | Live events received | p95 | Slowest | Estimated clock uncertainty |
| --- | ---: | ---: | ---: | ---: |
| [Public sample A](https://github.com/Zala0007/Krikbuzz/actions/runs/51636541590) | 600 / 600 | 72.5 ms | 151.5 ms | ±129.5 ms |
| [Public sample B](https://github.com/Zala0007/Krikbuzz/actions/runs/51635514376) | 600 / 600 | 115.5 ms | 145.5 ms | ±112.5 ms |

Each run followed 12 live deliveries on 50 sockets after catch-up. Both stayed under one second in those samples. **A separate workstation run exceeded one second on 19 of 400 events**, reaching 1,625.5 ms. Network paths and clock estimation affect results. These measurements give no uptime or latency guarantee.

Reproduce the read-only public check with `node fanout.js https://krikbuzz-live.flashy-lingo.workers.dev 50 12`. See [measurement details](ARCHITECTURE.md#measurement-method) before comparing runs.

## Run locally

Use Node.js 22, npm and Chrome for the browser checks.

```sh
git clone https://github.com/Zala0007/Krikbuzz.git
cd Krikbuzz
npm ci
npm run dev
```

Open [localhost on port 8787](http://127.0.0.1:8787). The first match request starts the simulator. [Local Wrangler configuration](local.jsonc) uses local SQLite and deterministic AI fallbacks. No cloud credentials are required for this path.

### Test logins

- **Guest** can watch, inspect the scorecard and ask questions immediately.
- **Fan** selects **Sign in → Create an account**. Use a fresh address such as `fan42@example.test` and a unique password of six or more characters. Sign out and use those credentials to log back in.
- **Operator** copies [.env.example](.env.example) to `.dev.vars` before local startup and sets a long random `ADMIN_TOKEN`. Pass it as a bearer token on `POST /api/matches/demo/simulate`. A fan gets HTTP 403. There is no shared admin login.

### Verification

Run in another terminal with the local server running. Only the unit tests run independently.

```sh
npm test
node contract.js
node browser.js
node voice.test.js
node studio.test.js http://127.0.0.1:8787
node fanout.js http://127.0.0.1:8787 50 12
```

The contract test creates a fan, a pick and chat traffic. Browser checks exercise three widths and offline reload. Voice tests stub speech input and playback around a real HTTP request. Studio checks inject a push event. For a real provider test, run `node push.browser.js http://127.0.0.1:8787` with Chrome and network access. It uses an isolated profile, leaves the match, waits for a wicket receipt and unsubscribes.

[Integration workflow](.github/workflows/verify.yml) · [Two-gateway setup](ARCHITECTURE.md#two-redis-gateways) · [API contract](ARCHITECTURE.md#api-contract)

### Deploy your own Worker

Choose a unique Worker name in [wrangler.jsonc](wrangler.jsonc). Use a Cloudflare account with SQLite Durable Objects and Workers AI available. Run `npx wrangler login`, then `npm run deploy`. Configure the optional operator secret using `npx wrangler secret put ADMIN_TOKEN`. Visit `/api/matches` to start play. Check `/api/health`, `/api/ai-status` and your account quotas. Keep secrets out of Git.

## AI usage log

| When | Tool | Contribution |
| --- | --- | --- |
| 24 Dec 2026 | OpenAI Codex | Assisted with the stadium artwork, UI, game engine, API, tests and deployment. |
| 25 Dec 2026 | OpenAI Codex | Assisted with browser captures, Cloudflare analytics retrieval and documentation. |
| During play | Workers AI · Gemma 4 | Selects reactions, classifies chat, maps questions to facts and orders highlights. [Runtime rules and fallbacks](ARCHITECTURE.md#ai-boundaries) |

The demo hosts one simulated fixture. Its player figures are fictional. [Manrope and Space Grotesk](https://fontsource.org/) and [Lucide](https://lucide.dev/) licenses are included in [public](public/).
