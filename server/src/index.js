import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { closePool } from './db/pool.js';

const server = http.createServer(app);

server.listen(env.port, () => {
  console.log(`Krikbuzz server listening on http://localhost:${env.port}`);
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
