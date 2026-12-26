# Krikbuzz Live

A real-time cricket match centre. An endless demo match runs on the server, and every fan sees each ball within a second.

**Live link:** krikbuzz-live-chi-six.vercel.app

## Feature status

| ID | Feature | Status | Notes |
|---|---|---|---|
| M1 | Sign up, log in, fan and admin roles | Done | Roles enforced on the server |
| M2 | Sequenced balls and scoreboard | Done | Overs count legal balls only |
| M3 | WebSocket fan-out and catch-up | Done | 50-client test passed locally; not yet run on a live link |
| M4 | Over predictions and leaderboard | Done | Next over only, 10 exact, 3 near |
| M5 | Fan chat, rate limit, AI moderation | Done | Live Gemini moderation still to be checked |
| M6 | AI commentary and Ask the match | Done | Live Gemini output still to be checked |
| M7 | Mobile UI, states, accessibility | Done | Loading, empty, error and offline states |
| G1 | Two instances with Redis | Done | Tested with two local servers |
| G2 | Innings summary | Done | Falls back to plain stats without AI |
| Bonus | Offline scorecard (PWA) | Done | Tested in Chromium |
| Bonus | Voice "Ask the match" | Built | Still to be tested with a microphone |
| Bonus | Wicket push notifications | Not built | |
| | Deployment | Not yet | |

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.test` | `FanDemo123` |
| Admin | `admin@krikbuzz.local` | `AdminDemo123` |

These are demo-only accounts. Set up each database once:

1. Put `ADMIN_EMAIL=admin@krikbuzz.local` and `ADMIN_PASSWORD=AdminDemo123` in the server settings, then run `npm run db:seed-admin`.
2. Create the fan with the server running (use your live URL after deploying):

```bash
curl -X POST http://localhost:4000/api/auth/signup \
  -H 'content-type: application/json' \
  -d '{"email":"fan@krikbuzz.test","password":"FanDemo123","name":"Demo Fan"}'
```

## Tech stack

| Layer | Used |
|---|---|
| Web | React, Vite |
| API and realtime | Node.js, Express, `ws` |
| Database | PostgreSQL (Neon) |
| AI | Google Gemini |
| Scaling | Redis pub/sub (optional) |

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagram, data model and trade-offs.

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

## Limitations

- Without the AI service, commentary uses templates and chat relies on a word list.
- Question answering is strict, so unusual wording may be refused.
- Voice input needs a browser with speech recognition.

## AI usage log

| Date (2026) | Tool | Used for | How it was checked |
|---|---|---|---|
| 22 Dec | Claude | Understanding the problem statement, reviewing the roadmap | Compared with the statement |
| 22-24 Dec | _name the assistant you built with_ | Step-by-step code for the first 16 commits | Unit and load tests |
| 24 Dec | Claude | Code review, API fixes, guardrails, Redis, offline and voice features | Unit, integration, load and browser tests |
| 25 Dec | Claude | Frontend redesign, API contract fixes, documentation | Browser and endpoint checks |
| Runtime | Google Gemini | Commentary, answer wording, moderation, innings summaries | Number check on generated text, fallbacks |