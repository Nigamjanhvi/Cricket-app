# Krikbuzz Live — Architecture & Engineering Deep Dive

## System Architecture

```text
+-------------------------------------------------------------------+
|  Browser / Mobile PWA Client (React + Vite + Tailwind CSS)        |
|  - Sticky Scoreboard + Tabs (Live / Predict / Chat / Ask AI)      |
|  - useLiveMatchSocket.ts (auto-reconnect + since=<lastSeq>)       |
|  - Service Worker (/sw.js) + localStorage offline cache (30 balls)|
|  - Wicket Alerts (Notification API) + Voice Ask (Web Speech API)  |
+---------------------------+-------------------+-------------------+
                            | HTTPS / REST      | WebSocket (/ws)
                            v                   v
+-------------------------------------------------------------------+
|  Node.js + Express + native `ws` Server (`server/index.js`)       |
|  - REST: /api/{health,auth,matches,balls,predictions,chat,ask}    |
|  - Auth Middleware (JWT + bcrypt + RBAC admin/fan)                |
|  - Rate Limiter (5 chat msgs / 10s sliding window)                |
|  - Always-Live Ball Simulator (3s tick, strict monotonic seq)     |
|  - WebSocket Hub (replay buffer + 30s ping/pong heartbeat)        |
+------------+-------------------+-------------------+--------------+
             |                   |                   |
             v                   v                   v
+--------------------+  +--------------------+  +-------------------+
| Redis Pub/Sub      |  | MongoDB (Mongoose) |  | Gemini API        |
| channel: match:*   |  | - users            |  | @google/genai     |
| (EventEmitter      |  | - matches          |  | (flash-lite)      |
|  fallback locally) |  | - balls            |  | - Commentary (M6a)|
|                    |  | - predictions      |  | - Moderation (M5) |
|                    |  | - chatmessages     |  | - Ask Match (M6b) |
|                    |  |                    |  | - Summary (G2)    |
+--------------------+  +--------------------+  +-------------------+
```

## Data Model & Indexes

| Collection | Key Fields | Indexes & Constraints |
| --- | --- | --- |
| `users` | `name`, `email`, `passwordHash`, `role` (`fan` \| `admin`) | Unique index on `email` |
| `matches` | `_id` (string, e.g. `"demo"`), `title`, `teamA`, `teamB`, `status`, `currentInnings`, `oversLimit`, `scoreboard`, `inningsSummaries[]` | Primary key `_id` |
| `balls` | `matchId`, `seq`, `innings`, `over`, `ballInOver`, `runs`, `extrasType`, `extrasRuns`, `isLegalBall`, `isWicket`, `wicketType`, `batter`, `bowler`, `commentary`, `timestamp` | Unique compound index `{ matchId: 1, seq: 1 }` |
| `predictions` | `matchId`, `userId`, `userName`, `innings`, `over`, `bucket` (`0-5` \| `6-10` \| `11+`), `points`, `createdAt` | Unique compound index `{ matchId: 1, userId: 1, innings: 1, over: 1 }` |
| `chatmessages` | `matchId`, `userId`, `userName`, `text`, `createdAt` | Compound index `{ matchId: 1, createdAt: -1 }` |

---

## Evaluation Deep Dives

### 1. How reconnecting fans catch up without gaps or duplicates
When a client disconnects and reconnects to `/ws?matchId=demo&since=<lastSeq>`, a naive DB query followed by registering the socket creates a race condition: any ball emitted *during* the MongoDB read would be permanently missed, or if the socket subscribed first without buffering, the same ball could be delivered twice.

Our WebSocket hub (`server/src/services/wsHub.js`) solves this in five atomic steps per connection:
1. **Register in `replaying` state**: Add the socket immediately to the match room with its own temporary FIFO `buffer: []` and initialize `lastSentSeq = since`.
2. **Fetch missed history**: Query MongoDB for all balls where `matchId === id && seq > since`, sorted ascending by `seq`.
3. **Stream historical replay**: Send every missed ball frame `{ type: "ball", seq, data, scoreboard }` and advance `lastSentSeq = ball.seq`.
4. **Drain the buffer safely**: Pop any live events captured while the DB read was running. For `ball` frames, send **only** events where `event.seq > conn.lastSentSeq` (updating `lastSentSeq`).
5. **Transition to `live`**: Subsequent broadcasts deliver directly to the socket with the same `seq <= conn.lastSentSeq` guard.

Because `seq` is strictly increasing per match (even across demo match loops), the client's view is guaranteed ordered, gapless, and duplicate-free.

### 2. How AI hallucinations are prevented
- **Zero-trust grounding for "Ask the Match" (M6b)**: `POST /api/matches/:id/ask` never asks Gemini to remember match state. It first runs `aggregateMatchStats()` (`server/src/utils/matchStats.js`) over the current iteration's persisted `Ball` documents to compute exact totals, overs, run rate, batter strike rates, bowler economies, fall of wickets, current partnership, and last 12 balls. That deterministic JSON object is passed as the **sole** factual context to Gemini.
- **Explicit refusal contract**: The system instruction forbids inventing, estimating, or extrapolating numbers and enforces the exact fallback sentence: `"I cannot answer that from the available match data."` for out-of-scope questions (weather, player ages, future results).
- **Single-ball scoping for commentary (M6a)**: Commentary receives only the 8 fields of that single delivery (never the full scoreboard), preventing invented totals or fictional match situations.
- **Demo loop isolation**: Because `"demo"` loops from innings 2 back to innings 1 while preserving monotonic `seq`, `selectCurrentIterationBalls()` and `selectLatestInningsRun()` stop at the last loop boundary so historical runs never contaminate active stats.

### 3. What breaks first at 100,000 concurrent fans — and how to scale it
On a single Node.js instance, the first bottlenecks at 100,000 concurrent fans are:
1. **OS file descriptors & socket memory**: Each idle WebSocket holds a TCP file descriptor plus TLS/Node buffer memory (~30–80 KB per socket = 3–8 GB RAM).
2. **Single-threaded JSON serialization & fan-out**: Even with pre-serialized frames, looping `ws.send()` over 100,000 sockets blocks the event loop and pushes p99 delivery latency past the 100ms budget.
3. **MongoDB read storms on reconnect**: If a brief network blip drops 20,000 clients simultaneously, 20,000 concurrent `balls?since=` queries will saturate MongoDB CPU and connection pools.
4. **In-memory chat rate limiting**: Per-process maps diverge once there are multiple API pods.

**Production scaling plan:**
- **Horizontal WebSocket Gateways**: Run multiple stateless WS pods behind an L7 load balancer (e.g., 10–20 pods × 5k–10k sockets each), tuned with raised `ulimit -n` and compact `ws` buffers.
- **Redis Pub/Sub -> Redis Streams / Fan-out Tier**: Already wired via `server/src/services/pubsub.js` on `match:<id>`. For 100k+ fans with zero loss across gateway restarts, pair Pub/Sub with Redis Streams (or Kafka) storing the last N hundred balls in RAM so reconnect replays hit Redis in sub-millisecond latency instead of MongoDB.
- **Edge/CDN Caching for REST reads**: Cache `GET /api/matches` and `GET /api/matches/:id/leaderboard` briefly (1–2s `s-maxage`) and put recent ball replay pages behind read replicas.
- **Distributed Rate Limiting & AI Queue**: Move chat sliding-window counters into Redis (`ZADD`/`ZREMRANGEBYSCORE`), and move non-blocking commentary/summary generation behind a bounded worker queue (BullMQ) so bursts of wickets or deliveries never starve user-facing `/ask` latency.
- **Single-writer Simulator**: Elect exactly one simulator leader via Redis distributed lock so scaling API nodes never emits duplicate deliveries.
