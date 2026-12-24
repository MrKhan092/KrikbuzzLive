# Krikbuzz Live

A real-time cricket match centre. An endless demo match runs on the server, and every fan sees each ball within a second.

**Live link:** _add your deployed URL here_

## Features

- **Live scoreboard and commentary** over WebSockets, with one AI line per ball
- **Catch-up after a dropped network:** missed balls are replayed in order
- **Over predictions** (0-5, 6-10, 11+ runs) with a live leaderboard
- **Fan chat** with a rate limit and AI moderation
- **Ask the match:** answers from stored balls only, by text or voice
- **Innings summaries**, offline scorecard (PWA) and optional Redis scaling

## Tech stack

| Layer | Used |
|---|---|
| Web | React, Vite |
| API and realtime | Node.js, Express, `ws` |
| Database | PostgreSQL (Neon) |
| AI | Google Gemini |
| Scaling | Redis pub/sub (optional) |

## Architecture

```mermaid
flowchart LR
  S[Simulator / admin] --> DB[(PostgreSQL)]
  DB --> H[WebSocket hub]
  H <-.-> R[(Redis, optional)]
  H --> F[Fans]
  DB --> P[Prediction scoring]
  DB --> AI[Gemini commentary and summaries]
  AI --> H
```

Each ball is saved with the next `seq` before it is broadcast. Scoring and AI run afterwards, so they never delay the feed.

## Getting started

You need Node.js 20 or newer and a PostgreSQL database.

```bash
git clone <your-repo-url> && cd Krikbuzz
cp server/.env.example server/.env
cp client/.env.example client/.env
npm --prefix server install
npm --prefix client install
npm run db:migrate
npm run db:seed-admin
```

Then run each of these in its own terminal and open http://localhost:5173:

```bash
npm run dev:server
npm run dev:client
```

## Environment variables (`server/.env`)

| Name | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random string for signing tokens |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Admin account created by the seed |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI features |
| `CORS_ORIGIN` | Your site URL |
| `REDIS_URL` | Only when running two or more servers |

## API

| Method and path | Access | Notes |
|---|---|---|
| `GET /api/health` | public | `{ "status": "ok" }` |
| `POST /api/auth/signup` | public | `{email, password, name}` returns `{token, user}` |
| `POST /api/auth/login` | public | `{email, password}` |
| `GET /api/matches` | public | list of matches |
| `GET /api/matches/:id/balls?since=<seq>` | public | every ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | public | replay, then live |
| `POST /api/matches/:id/predictions` | fan | `{innings, over, bucket}`, next over only |
| `GET /api/matches/:id/leaderboard` | public | points table |
| `POST /api/matches/:id/chat` | fan | `{text}`; 429 over 5 per 10s, 422 if abusive |
| `POST /api/matches/:id/ask` | fan | `{question}` returns `{answer}` |
| `POST /api/matches/:id/simulate` | admin | bowl balls by hand |

Authenticated requests send `Authorization: Bearer <token>`. Each loop of the demo match is one innings, so `innings` is always `1`.

## Tests

```bash
npm run test:server        # unit and HTTP tests
npm run test:integration   # needs a running server
npm run test:ws-load       # 50 clients, drop and reconnect
```

## Deployment

The `Dockerfile` builds one service that serves the web app, API and WebSocket. Use a host that supports WebSockets and does not sleep. Set the variables above plus `NODE_ENV=production`, then test the live link:

```bash
API_URL=https://your-app WS_URL=wss://your-app npm run test:ws-load
```

## Design decisions

**How does a reconnecting fan get missed balls?** The browser remembers the last `seq` and reconnects with `since`. The server queues live balls while it replays, then sends them in order without duplicates.

**How is the AI stopped from inventing stats?** The server works out the facts from stored balls and refuses questions it cannot match to them. Gemini only words the answer, and its text is dropped if it contains a number that is not in the facts.

**What breaks first at 100,000 fans?** WebSocket memory and fan-out per server, so add servers behind a load balancer and connect them with Redis. Then reconnect storms hit the database, so cache the scoreboard and recent balls.

## Limitations

- Without the AI service, commentary uses templates and chat relies on a word list.
- Question answering is strict, so unusual wording may be refused.
- Voice input needs a browser with speech recognition.