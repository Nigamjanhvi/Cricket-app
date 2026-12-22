# Krikbuzz Live

A real-time cricket match centre engineered with **Node.js**, **Express**, native **WebSockets (`ws`)**, **MongoDB (Mongoose)**, optional **Redis (`ioredis`) Pub/Sub**, **React (Vite) + Tailwind CSS**, and the **Gemini API (`@google/genai`)**.

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in the values for your environment:
```bash
cp .env.example .env
```

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP & WebSocket server port | `3000` |
| `NODE_ENV` | `development` or `production` | `development` |
| `MONGODB_URI` | MongoDB connection string (falls back to in-memory store when unset) | `""` |
| `JWT_SECRET` | Secret used to sign HS256 JWT tokens | Ephemeral runtime key |
| `REDIS_URL` | Optional Redis URL for multi-instance Pub/Sub fan-out | `""` (in-memory EventEmitter) |
| `GEMINI_API_KEY` | Required server-side key for ball commentary, chat moderation, Ask the Match, and innings summaries | `""` |
| `SIMULATOR_INTERVAL_MS` | Delay between live deliveries in ms | `3000` |
| `DEMO_OVERS_LIMIT` | Overs per innings before looping the demo match | `5` |

### 3. Run in development
```bash
npm run dev
```
Open `http://localhost:3000`. The always-live simulator for match `"demo"` starts automatically on boot.

### 4. Production build & run
```bash
npm run build
NODE_ENV=production node server/index.js
```

## Demo Accounts (Seeded on Startup)
| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@krikbuzz.live` | `Admin@123` |
| **Fan** | `fan@krikbuzz.live` | `Fan@123` |

*(Quick-fill buttons for both accounts are available inside the Sign In modal.)*

## Feature Checklist

### Must-Haves (M1–M7)
- [x] **M1 — Auth & RBAC**: Bcrypt password hashing, JWT signup/login, `requireAuth` and `requireAdmin` middleware, seeded fan & admin accounts.
- [x] **M2 — Cricket Data Model & Always-Live Simulator**: `Match` & `Ball` schemas with unique `{ matchId, seq }` index, legal-ball vs wide/no-ball rules, overs (`X.Y`), run rate, automatic innings transitions, and continuous looping with strictly increasing `seq`.
- [x] **M3 — Native WebSocket Hub & Reconnect Replay**: `/ws?matchId=<id>&since=<seq>` with gapless, duplicate-free temporary replay buffer and 30s heartbeat ping/pong.
- [x] **M4 — Predictions & Leaderboard**: Strict bucket validation (`0-5`, `6-10`, `11+`), server-side over-lock checks, unique `{ matchId, userId, innings, over }` index, end-of-over scoring (`10` exact, `3` adjacent, `0` otherwise), and live WebSocket `leaderboard_update`.
- [x] **M5 — Moderated Fan Chat**: 5 messages / 10 seconds sliding-window rate limiter (`429`), fast regex pre-filter + Gemini structured JSON moderation (`422` when blocked, never persisted or broadcast).
- [x] **M6a/M6b — AI Commentary & Grounded "Ask the Match"**: Non-blocking `setImmediate` single-ball commentary (`commentary_update`), deterministic MongoDB stats aggregation passed as sole context to Gemini with explicit refusal rules.
- [x] **M7 — Mobile-First React Client**: Sticky live scoreboard, connection status badge, color-coded last-6 pills, tabbed desktop/mobile navigation, `aria-live="polite"`, skeletons, error banners, and admin simulator controls.

### Growth / Stretch (G1–G2)
- [x] **G1 — Redis Pub/Sub Scaling**: `server/src/services/pubsub.js` publishes/subscribes on `match:<id>` when `REDIS_URL` is configured, gracefully falling back to in-memory `EventEmitter`.
- [x] **G2 — AI Innings Summary**: Asynchronously generates and stores a 3-bullet innings recap on the `Match` document at the end of every innings and broadcasts `innings_summary`.

### Bonus Features (1–3)
- [x] **Bonus 1 — Wicket Notifications**: Browser `Notification` API toggle with in-app toast fallback when `isWicket: true` arrives.
- [x] **Bonus 2 — Offline PWA Scorecard**: `manifest.json`, `sw.js`, PNG + maskable icons, in-app `Install App` prompt, and `localStorage` cache of latest scoreboard + last 30 balls.
- [x] **Bonus 3 — Voice "Ask the Match"**: Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) microphone input and optional `window.speechSynthesis` answer playback.

## Testing & Load Verification
```bash
# Unit tests (score engine, predictions, stats aggregator, WS replay, AI service)
npx tsx --test server/src/utils/*.test.js server/src/services/*.test.js

# API contract integration test suite (in-memory isolated server)
npm run test:contract

# Run contract tests against an already-running server with live Gemini
CONTRACT_BASE_URL=http://localhost:3000 TEST_LIVE_AI=1 npm run test:contract

# 50-client concurrent WebSocket reconnect & latency load test
npm run loadtest
```

## AI Usage Log
| Feature | Model / Mechanism | Grounding & Fallback Strategy |
| --- | --- | --- |
| Live Ball Commentary (M6a) | `gemini-3.5-flash-lite` (async `setImmediate`) | Prompt receives **only** the single ball JSON. Deterministic commentary template fallback on rate limit/error. |
| Chat Moderation (M5) | Regex pre-filter + `gemini-3.5-flash-lite` JSON schema | Blocks unambiguously abusive text immediately; Gemini returns `{ allowed, reason }`. Fails closed (`503`/`502`) rather than bypassing moderation. |
| Ask the Match (M6b) | `gemini-3.5-flash-lite` | Prompt receives **only** deterministic stats JSON computed from DB balls; instructed to reply `"I cannot answer that from the available match data."` when unsupported. |
| Innings Summary (G2) | `gemini-3.5-flash-lite` JSON schema (async `setImmediate`) | Prompt receives **only** completed innings stats JSON; deterministic 3-bullet summary fallback on rate limit/error. |
| Engineering Assistance | AI Coding Assistant | Used iteratively to scaffold modules, review edge cases (loop `seq` isolation, WS replay race condition), write unit/contract tests, and verify rendered UI across desktop and mobile viewports. All business logic, schemas, and tests were verified directly by running them. |
