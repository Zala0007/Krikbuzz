# Krikbuzz Live · Architecture

[Watch the demo](https://krikbuzz-live.flashy-lingo.workers.dev) · [Product tour](README.md) · [API contract](#api-contract) · [Walkthrough](#twenty-minute-walkthrough)

**One delivery has one sequence number, even when it adds no legal ball.** That number connects scoring, replay, commentary and wicket alerts. The public deployment has one fixture, `demo`. Its match object owns the simulation and its SQLite database.

## From the stadium to storage

```mermaid
flowchart TB
  subgraph Client["Fan device"]
    UI["Match centre · app.js"]
    Studio["Over explorer, voice and alerts · studio.js"]
    SW["Offline shell and push · sw.js"]
    Studio <--> UI
    SW --> UI
  end
  UI <-->|"REST and WebSocket"| Worker["Worker · server.js"]
  Worker --> Static["Static assets"]
  Worker <-->|"MATCH.getByName"| Router
  subgraph Object["Durable Object · demo"]
    Router["Routes and session checks"]
    Alarm["Alarm"] --> Game["game.js · deliver"]
    Router --> Picks["Picks and chat"]
    Router --> Questions["questions.js · fact selection"]
    Game --> Tick["tick · score and settlement"]
    Tick --> DB[("SQLite")]
    Picks <--> DB
    Questions --> DB
    DB --> Replay["stream.js · ordered replay"]
    Replay --> Hub["WebSocket hub"]
    Tick --> Hub
    Hub --> Router
  end
  Tick -->|"background"| AI["ai.js · Workers AI"]
  Questions <--> AI
  Picks -->|"moderation"| AI
  Tick -->|"wicket"| Push["Encrypted Web Push"]
  Push --> SW
```

The [Worker](server.js) handles health and AI status, serves [assets](public/) and directs match traffic to the named object. [Production bindings](wrangler.jsonc) enable Workers AI. [Local bindings](local.jsonc) keep the same scoring and storage paths without remote inference.

## One ball, in order

1. The first match request starts the alarm. The target interval is 2,300 ms. Alarm scheduling and network delivery are best effort. The object resumes from the latest stored score after restart.
2. [`deliver`](game.js) advances the sequence on every event. A wide or no-ball adds an extra without advancing the legal count. Six legal deliveries complete an over. For example, 23 runs after 14 legal balls displays **23 in 2.2 overs** with a rate of **9.86** because `23 × 6 / 14 = 9.857…`.
3. [`tick`](server.js) inserts the delivery and settles any completed over in one synchronous SQLite transaction. A chase ending mid-over settles that partial over. The object broadcasts the ball after the transaction and sends updated leaders when settlement occurs.
4. Background work receives a copy of the ball. A valid reaction updates the corresponding row and sends a commentary event for that same sequence. A wicket also schedules push delivery. Neither operation holds up the initial broadcast.
5. India bats first and Australia chases one more than India scored. Ten wickets, 60 legal deliveries or a successful chase end play for that innings. The next game reuses `demo`. Innings identifiers and delivery sequences keep increasing.

## Reconnecting without losing a ball

The UI loads `GET /api/matches/demo/state` before opening its socket. The newest stored ball supplies the initial cursor. A delivery between those two requests is already recoverable.

```mermaid
sequenceDiagram
  participant F as Fan
  participant M as Match object
  participant D as SQLite
  M->>F: Live ball 104
  Note over F: Network drops after applying 104
  M->>D: Commit 105 and 106
  F->>M: Reconnect with since=104
  M->>M: Exclude socket from live broadcast
  loop While cursor is behind the current head
    M->>D: Read seq greater than cursor in ascending order
    D-->>M: Up to 100 committed rows
    M-->>F: One frame per ball, starting at 105
    M->>M: Advance cursor and recheck head
  end
  M->>M: Remove socket from catchingUp
  M-->>F: Next live ball
```

**Why the handoff works.** The broadcaster skips sockets in `catchingUp`. [Replay](stream.js) can yield between pages. If another delivery commits during a yield, [the replay loop](server.js) observes the higher head on its next check. The final check and removal from the set have no intervening await. A failed replay closes the socket so the client can resume from the last sequence it applied.

**Browser recovery.** [The client](public/app.js) skips duplicates and closes on a gap. A randomized reconnect delay spreads retries. A watchdog checks for a stale connection even when the operating system leaves the socket open. Only ball history has ordered replay. Chat, leader updates, commentary patches and summaries can be refreshed from saved state.

**HTTP differs in one detail.** `GET /balls?since=N` captures the head at request start. It streams ascending pages of 100 into a single JSON array, so a busy match cannot extend a history response indefinitely. Starting from zero may transfer the entire lifetime of the fixture. Prefer a recent cursor.

## Data model

SQLite lives inside the match object. This diagram shows logical relationships. The composite pick key and unique email constraint enforce the corresponding uniqueness rules.

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : owns
  USERS ||--o{ PICKS : submits
  USERS ||--o{ CHAT : writes
  USERS {
    text id PK
    text email UK
    text name
    text salt
    text digest
    text role
  }
  SESSIONS {
    text token PK
    text id
    integer expires
  }
  PICKS {
    integer innings PK
    integer overNum PK
    text id PK
    text bucket
    integer points
  }
  CHAT {
    text id
    text name
    text text
    integer time
  }
  BALLS {
    integer seq PK
    text data
  }
  SUMMARIES {
    integer innings PK
    text data
  }
  ALERTS {
    text endpoint PK
    text data
    integer expires
  }
```

- **Balls** store a delivery and full score snapshot as JSON. Score fields are computed by the game engine. Only the commentary text can be enriched later. Summaries store three highlights by innings.
- **Picks** start with null points. A settled zero is distinct from a pending pick. The leaderboard sums settled points across all innings and returns the top 50.
- **Chat** stores the sender ID and display name alongside the message. The snapshot returns up to 60 recent messages in chronological order.
- **Alerts** belong to a browser subscription. The VAPID key pair stays in private object storage. Only the public key is returned to clients.

### Identity and write permissions

Signup normalizes email and creates a fan. Passwords use salted PBKDF2-SHA256 with 100,000 iterations. The server checks bearer sessions against the stored role and seven-day expiry. Logout deletes the session. A private `ADMIN_TOKEN` can authorize the simulator directly. It grants no public signup path to admin.

Sessions are stored in the browser’s local storage and as tokens in SQLite. Email ownership is unverified. For a larger deployment, isolate identity from fixtures, store token digests, harden the browser against script injection and add email verification. Rate windows live in memory and can reset when the object restarts.

### Prediction example

The server computes the next open innings and over from the latest delivery. The first event locks an over, including a wide at zero legal balls. The check and insertion run without an asynchronous gap. The composite key `(innings, overNum, id)` prevents duplicate picks.

| Over result | Pick 0–5 | Pick 6–10 | Pick 11+ |
| --- | ---: | ---: | ---: |
| 5 runs | 10 | 3 | 0 |
| 9 runs | 3 | 10 | 3 |
| 11 runs | 0 | 3 | 10 |

The engine uses distance between bucket indices. Unplayed overs earn nothing. A closed over or a repeat submission returns HTTP 409.

## AI boundaries

[`ai.js`](ai.js) calls `@cf/google/gemma-4-26b-a4b-it` through the Worker binding. Each inference wait is bounded at 4.5 seconds. Timeouts, invalid output or missing bindings leave a deterministic path available.

| Task | Authority for facts | What inference can change |
| --- | --- | --- |
| Commentary | The delivery supplies batter, bowler, result and runs. A factual line ships immediately. | A validated exclamation can precede the line. A previous reaction for the same result may be reused. |
| Ask the match | [questions.js](questions.js) reads a snapshot of the current game, including the first innings during a chase. | Select supported fact keys. Application code formats the numbers. Unsupported requests receive a refusal. |
| Chat | Rate checks and local abuse rules run before publication. | Classification can reject additional messages. During outages the lexical filter alone has lower coverage. |
| Innings recap | Code derives highlight candidates from completed deliveries. | Order the candidates. A deterministic selection supplies three highlights when inference fails. |

For “What happened in over one?”, the server can filter recorded deliveries and count runs, wickets, boundaries, dots and extras directly. For broader phrasing it can use the model to select known facts. This limits fabricated numbers, although an ambiguous question can still select the wrong fact. [Question tests](questions.test.js) and [engine tests](game.test.js) exercise these boundaries.

Voice uses the same ask endpoint. The browser submits recognized text and reads the displayed answer aloud. A request counter prevents an older response from interrupting a newer one. The browser’s recognition service may require a network connection.

## API contract

Use `M = /api/matches/demo` in the route table. Send JSON request bodies and `Authorization: Bearer <token>` for protected writes. The only supported match ID is `demo`.

| Method and route | Access | Input or response |
| --- | --- | --- |
| `GET /api/health` | Public | `{"status":"ok"}` |
| `GET /api/ai-status` | Public | Cached inference probe |
| `POST /api/auth/signup` | Public | `{email,password,name}` → `{token,user}` |
| `POST /api/auth/login` | Public | `{email,password}` → `{token,user}` |
| `POST /api/auth/logout` | Session | Revoke bearer session |
| `GET /api/matches` | Public | `{matches}` |
| `GET M/state` | Optional session | Current game, newest 30 balls first, chat, leaders, latest summary and up to 12 personal picks |
| `GET M/balls?since=104` | Public | `{"balls":[...]}` with integer sequences strictly greater than 104 |
| `GET M/leaderboard` | Public | `{leaderboard}` |
| `POST M/predictions` | Fan | `{innings,over,bucket}` with one-based over and `0-5`, `6-10` or `11+` |
| `POST M/chat` | Fan | `{text}` up to 240 characters. Five attempts per ten seconds. Blocked messages count. HTTP 422 for abuse and 429 for throttling. |
| `POST M/ask` | Public | `{question}` up to 240 characters → `{answer}`. Limit of 20 per minute per IP. |
| `GET M/alerts` | Public | `{publicKey}` for push registration |
| `POST M/alerts` | Public | `{subscription,enabled}` → `{expires}` |
| `POST M/simulate` | Admin | `{}` advances the match. Missing or insufficient credentials receive 401 or 403. |

### Inspect a real delivery

With the portal open, run this in the browser console to observe the next delivery without replaying the full history.

```js
const state = await fetch('/api/matches/demo/state').then(r => r.json())
const since = state.balls[0]?.seq ?? 0
const url = new URL('/ws', location.href)
url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
url.search = new URLSearchParams({ matchId: 'demo', since })
const socket = new WebSocket(url)
socket.onmessage = event => {
  const message = JSON.parse(event.data)
  if (message.type === 'ball') {
    console.log(message.seq, message.result, message.score)
    socket.close()
  }
}
```

The default `/ws?matchId=demo&since=N` frame omits `score.players` and `score.recent` to reduce bytes. The portal adds `&view=card` for full snapshots. Advance the cursor only on `type: "ball"`. A commentary event can reuse the sequence of a previous delivery.

## Offline and push delivery

[The service worker](public/sw.js) caches the application shell. The page saves a score snapshot without chat and personal picks. Offline reload can display that snapshot with a visible offline state. Background delivery requires a supported push provider and notification permission.

A subscription lasts 15 minutes. Registration sends a test notification. A wicket schedules encrypted push independently of the score broadcast. The service worker records a receipt locally and can focus the match on click. The page checks for confirmation after six seconds and supports an open-tab fallback. A receipt establishes service worker delivery. Operating system settings can still suppress banners.

## Two Redis gateways

This optional deployment runs in [integration CI](.github/workflows/verify.yml). The public endpoint follows the direct Worker path shown above.

```mermaid
flowchart LR
  M["Match source"] -->|"full socket"| P["Publisher"]
  P --> R[("Redis Pub/Sub")]
  R --> A["Gateway 8801"]
  R --> B["Gateway 8802"]
  M -.->|"REST replay"| A
  M -.->|"REST replay"| B
  A --> X["25 clients"]
  B --> Y["25 clients"]
```

Run Redis 7 on loopback port 6379. Start the following commands in separate terminals from the repository root. The examples use POSIX shell syntax.

```sh
npm run dev -- --port 8790
node scale/publisher.js
PORT=8801 node scale/gateway.js
PORT=8802 node scale/gateway.js
node scale/verify.js
```

PowerShell users can start each gateway with `$env:PORT = '8801'` followed by `node scale/gateway.js`, changing the second terminal to 8802. Override `REDIS_URL` and `MATCH_ORIGIN` when needed.

[The publisher](scale/publisher.js) maintains one upstream socket. [Each gateway](scale/gateway.js) subscribes before accepting clients, buffers live overlap during REST replay and drops duplicate sequences. Gaps, broker reconnects or slow consumers trigger reconnection. [Verification](scale/verify.js) checks three replayed and six live balls per client. Pub/Sub has no durable backlog. The bridge depends on one publisher and buffers each replay response in memory.

## Measurement method

[Cloudflare snapshot](docs/cloudflare.json) · [GraphQL source](docs/metrics.graphql) · [Delivery results](README.md#performance)

Run the query against Cloudflare’s GraphQL Analytics API using an authorized account. Supply `account` privately and pass the snapshot’s `start` and `end` values as UTC variables. The range includes its start and excludes its end. The snapshot extracts the first account’s aggregate rows and keeps the hourly Worker series. Divide CPU microseconds by 1,000 for milliseconds. The counts alone cannot identify which routes or alarms produced the errors. Investigate with timestamped invocation logs before assigning a cause.

[fanout.js](fanout.js) estimates clock offset from the shortest of five round trips. Half that round trip gives the reported clock uncertainty. It checks sequence continuity and measures live frame arrival against server timestamps once all sockets are ready. The test excludes initial connection, replay and browser rendering. A single runner shares a network path across clients. Global latency requires additional regions and sustained trials.

## What changes at 100,000 fans?

The first likely bottleneck is one object holding sockets and iterating over fans for each broadcast. A reconnect storm also multiplies database reads. The 50-client measurements cannot establish capacity at this scale.

1. **Keep one writer per match.** Partition independent games, preserve order within a game and publish committed sequences to regional gateways.
2. **Bound recovery costs.** Use a durable stream or replay log behind the gateways. Cache recent ranges, spread retries with jitter and disconnect slow readers with their last usable cursor.
3. **Reduce repeated work.** Cache state and leaderboard snapshots. Move push fan-out, chat processing and inference onto independent queues with separate capacity limits.
4. **Plan retention.** At the target cadence a fixture writes about 37,565 rows per day. Full snapshots simplify restart but repeat player data. Archive old partitions and use checkpoints plus deltas for longer retention.
5. **Measure failure modes.** Track alarm drift, sequence gaps, queue depth, replay lag, per-region latency and error counts. Test broker interruption and mass reconnect before raising traffic limits.

## Twenty-minute walkthrough

| Minutes | Demonstration |
| --- | --- |
| 0–3 | Compare the delivery sequence and legal count during a wide. Verify run rate from the scorecard. |
| 3–7 | Disconnect for ten seconds. Inspect the reconnect cursor and first recovered frame in DevTools. Compare with the REST history from the same cursor. |
| 7–11 | Submit a pick, repeat it to trigger 409 and check settlement after the over. Show the composite key and transaction. |
| 11–15 | Compare a spoken top-scorer reply with the card. Ask an unsupported question. Trace the fact selection and fallback. |
| 15–18 | Show the contract checks and two-gateway run. Explain why Worker CPU and socket latency differ. |
| 18–20 | Identify the single-object limit, then describe how gateways recover when Pub/Sub drops a message. |
