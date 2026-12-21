# Krikbuzz — Live Mini Cricbuzz

A real-time cricket simulation and fan engagement app where an endless `demo` match runs continuously, broadcasting every ball over WebSockets with live commentary, over predictions, fan chat, and grounded AI Q&A.

## Stack
- **Backend:** Node.js, Express, `ws` (JavaScript)
- **Database:** PostgreSQL (Neon DB)
- **Frontend:** React + Vite (JavaScript)
- **AI:** Google Gemini (async commentary, grounded Q&A, innings summaries)
- **Optional scaling (G1):** Redis pub/sub for multi-server WebSocket broadcast

## Structure
```text
.
├── server/          # Node.js API, ball simulator, WebSocket server, AI workers
│   ├── src/
│   └── .env.example
├── client/          # React + Vite web app
│   ├── src/
│   └── .env.example
└── package.json     # Convenience scripts for running server and client
```

## Setup (Work in Progress)
1. Copy `server/.env.example` to `server/.env` and fill in your Neon DB URL, JWT secret, admin credentials, and Gemini API key.
2. Copy `client/.env.example` to `client/.env`.
3. Install dependencies and start dev servers once added in upcoming steps:
   ```bash
   npm run dev:server
   npm run dev:client
   ```
