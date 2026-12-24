# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Clients
    W[React web app / PWA]
  end
  subgraph Server["Node.js server (one or more)"]
    API[REST API]
    SIM[Ball simulator]
    HUB[WebSocket hub]
    JOBS[Scoring, commentary, summaries]
  end
  DB[(PostgreSQL)]
  R[(Redis, optional)]
  AI[Google Gemini]

  W -->|HTTP| API
  W <-->|WebSocket| HUB
  API --> DB
  SIM -->|save ball| DB
  SIM --> HUB
  SIM --> JOBS
  JOBS --> DB
  JOBS --> HUB
  JOBS --> AI
  API --> AI
  HUB <-.->|pub/sub| R
```

## Life of a ball

```mermaid
sequenceDiagram
  participant S as Simulator
  participant D as PostgreSQL
  participant H as WebSocket hub
  participant F as Fans
  participant G as Gemini
  S->>D: lock match, save ball with next seq
  D-->>S: committed
  S->>H: ball and scoreboard
  H->>F: type "ball", seq
  S->>D: score any finished over
  S->>G: ask for one line (not awaited by the feed)
  G-->>S: commentary
  S->>H: commentary update
  H->>F: type "commentary"
```

## Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ messages : sends
  matches ||--o{ balls : has
  matches ||--o{ predictions : has
  matches ||--o{ messages : has
  matches ||--o{ innings_summaries : has
  users {
    uuid id PK
    text email UK
    text password_hash
    text role "fan or admin"
  }
  matches {
    text id PK
    text batting_team
    text bowling_team
    int loop_number
  }
  balls {
    bigint seq PK
    text match_id FK
    int loop_number
    int over_number
    int ball_in_over
    text outcome
    int total_runs
    bool is_legal_ball
    bool is_wicket
    text commentary
  }
  predictions {
    bigint id PK
    uuid user_id FK
    int loop_number
    int over_number
    text bucket
    int points
  }
  messages {
    bigint id PK
    uuid user_id FK
    text body
  }
  innings_summaries {
    bigint id PK
    int loop_number
    jsonb stats
    text summary
  }
```

- `balls` is the source of truth: the scoreboard is calculated from it, never stored separately.
- A unique key on `predictions (user_id, match_id, loop_number, over_number)` blocks double picks.
- `loop_number` separates replays of the demo match while `seq` keeps rising.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Compute the scoreboard from balls on each request | Always correct, simple | Repeated work; cache it at scale |
| `seq` from the highest saved value, under a match row lock | No gaps, survives restarts | One writer at a time per match |
| Plain `ws` with replay from the database | Small and explicit | Reconnect logic is our own |
| AI runs after the broadcast | The feed never waits | Commentary arrives a moment later |
| Rule-based facts, AI only words them | Cannot invent statistics | Refuses unusual phrasing |
| Moderation allows the message if AI is down | Chat keeps working | Only the word list applies then |
| Redis optional | Easy local setup | Needed before adding a second server |
| One innings per loop | Simpler match flow | `innings` is always 1 |

## Failure handling

- **Dropped client:** reconnects with backoff and `since=<last seq>`.
- **Gemini error or quota:** template commentary; answers use the computed text.
- **Server restart:** `seq` and scores resume from the database.
- **Simulator server stops (with Redis):** another instance takes over.

## Scaling to 100,000 fans

WebSocket memory and fan-out break first, so add servers behind a load balancer, connected through Redis. Reconnect storms hit the database next, so cache the scoreboard and recent balls, and serve the web app from a CDN.