# How Krikbuzz Live works

```mermaid
flowchart LR
  B[Browser] -->|HTML, CSS, JS| A[Worker assets]
  B -->|HTTP and WebSocket| W[Cloudflare Worker]
  W --> D[Match Durable Object]
  T[2.3 second alarm] --> D
  D --> S[(SQLite)]
  D -->|Committed delivery| B
  D -->|Constrained prompts| L[Workers AI]
  L -->|Validated update| D
```

## Walkthrough

1. Open game.js. The current innings tracks two batting indexes, extras, legal balls and a monotonic sequence. A wide or no-ball adds one without consuming a legal delivery. A single or three changes ends. End-of-over rotation is applied independently. Ten wickets, sixty legal balls or a successful chase closes the innings. The next delivery starts the next innings. Odd innings set targets and even innings chase them. This simplified simulation omits free hits, byes and run-outs.
2. Open server.js. One named Durable Object owns the demo. A persistent alarm schedules its successor before producing a ball. tick commits the snapshot and over settlement in a synchronous transaction, sends the ball and starts inference with a copy. A late model response can only update its own sequence.
3. In public/app.js follow init and connect. The first snapshot supplies a cursor. The socket joins with since equal to the last applied sequence. While the server sends ordered pages of 100 rows it excludes that socket from live broadcasts. After each yield it checks the newest committed sequence. The final cursor check and promotion happen synchronously. The client ignores duplicates and reconnects on a gap or stalled feed. Only deliveries have replay guarantees. The default wire format omits the roster and over history. The app requests view=card for full snapshots.
4. In ai.js the model chooses from fact keys or a limited set of reactions. Numeric outputs come from server code. Unsupported questions return a refusal. Keyword matching can misinterpret complex questions. The chat filter catches common abusive words before model classification. During a model outage only this first layer remains.
5. Look at the predictions handler. The next allowed over comes from the most recent delivery, including an illegal first ball. A composite primary key prevents a second pick. Settlement compares bucket distance and awards 10, 3 or 0. Unplayed overs award nothing. The leaderboard aggregates settled picks across loops.

## Data model

### Voice and grounded questions

The browser sends the recognized transcript through the same POST request used by typed input. The server reads backwards from the newest sequence until the previous game, then passes a consistent snapshot to questions.js. It can resolve explicit over numbers, time windows, legal-ball coordinates and matchups directly. For open questions, the model selects allowed fact keys for batting, bowling and team summaries. Only the server renders the numbers. When inference is unavailable, common phrasing still works. Speech playback uses the displayed answer. A request counter prevents a delayed reply from interrupting the next question.

| Table | Keys and values |
| --- | --- |
| users | UUID, unique normalized email, display name, PBKDF2 salt and digest, role |
| sessions | Random bearer token, user id, seven-day expiry |
| balls | Integer sequence primary key, delivery and scoreboard JSON |
| picks | Unique innings, over and fan, bucket and nullable points |
| chat | Fan id, display name, text, timestamp |
| summaries | Innings primary key, three ordered facts |
| alerts | HTTPS subscription endpoint, browser public subscription data, expiry |

A fan cannot assign a role at signup. Admin simulation also supports an operator secret. Bearer sessions are stored in browser local storage. For a larger production service, isolate identity, add revocation, harden browser security and store token digests.

## Reproduce the demo in a walkthrough

- **Minutes 0–3** · Show the scoreboard and a wide. Compare the delivery sequence, legal-ball count and rate. The rate is six times the total divided by legal deliveries.
- **Minutes 3–7** · Open the Network panel, choose the WebSocket connection and note a sequence. Go offline for ten seconds, then return online. Inspect the new socket cursor and first recovered sequence. Compare with GET /api/matches/demo/balls?since=10 using a recent cursor in place of 10.
- **Minutes 7–11** · Sign up, pick a bucket and point out the primary key in server.js. Try to pick the same over again through the API. Watch the leaderboard after the sixth legal delivery.
- **Minutes 11–15** · Ask for the leading scorer, then ask for tomorrow's weather. Compare the answer with the batting card. Show the mocked invalid model response in game.test.js and explain why it cannot change the score.
- **Minutes 15–18** · Show the local contract run. Explain why clock correction matters, how a socket joins the live stream, and which messages have replay support.
- **Minutes 18–20** · Discuss the trade-offs below. Explain the difference between a small fan-out measurement and a sustained load test.

## At 100,000 fans

The first bottleneck is socket capacity and serial fan-out on the single match object. Split transport across regional socket gateways and keep one authoritative sequencer. Publish each committed sequence through Redis or a durable stream, detect gaps at each gateway and replay from the durable log. Bound each subscriber queue and force slow readers to resume by cursor. Cache the current snapshot and leaderboard. Move chat and inference to separate workers. During a reconnect storm add jitter and avoid simultaneous full history requests.

Full snapshots simplify restarts and cost about 37,565 rows per day. REST history fixes a high-water mark on entry and streams pages of 100 deliveries. Very old cursors still cost bandwidth. At sustained scale archive historical partitions and store deltas between checkpoints. Alarm execution and internet latency are best effort.

## Two Redis gateway replicas

Run Redis on the loopback interface on port 6379 and start the local match server with `npm run dev -- --port 8790`. In separate terminals run `node scale/publisher.js` and two copies of `node scale/gateway.js` with PORT set to 8801 and 8802. Run `node scale/verify.js` for three replayed and six live balls per client. The workflow in .github/workflows/verify.yml automates this setup. Use REDIS_URL and MATCH_ORIGIN to override local defaults.

The publisher consumes one full upstream WebSocket. Each gateway subscribes before accepting its clients, queues events during REST replay and drops sequence duplicates. Gaps, broker reconnects and slow readers cause a reconnect by cursor. A deployment would route /ws through a TLS load balancer to these replicas and other paths to the match source. The public URL currently runs on the direct Worker path. The gateway replay currently buffers the REST response and the bridge is a single publisher.

## Wicket alerts

An opt-in subscription lasts 15 minutes. The match object keeps the VAPID key pair in private object storage. Only the public key goes to the browser. A wicket schedules encrypted Web Push fan-out separately from the delivery stream. Expired and rejected subscriptions are pruned. At higher volume move notification delivery to a queue. The browser service worker displays the alert and focuses the match when the fan taps it.
