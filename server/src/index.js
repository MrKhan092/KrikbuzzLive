import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { closePool } from './db/pool.js';
import { attachWebSocketServer, receiveFromBus } from './ws/wsServer.js';
import { closeBus, connectBus } from './services/bus.js';
import { registerPredictionListeners } from './services/predictionService.js';
import { registerCommentaryListeners } from './services/commentaryService.js';
import { registerSummaryListeners } from './services/summaryService.js';
import { startAutoSimulator } from './services/autoSimulator.js';

if (await connectBus(receiveFromBus)) console.log('Redis pub/sub connected');
const server = http.createServer(app);
const wsServer = attachWebSocketServer(server);
const unsubscribePredictions = registerPredictionListeners();
const unsubscribeCommentary = registerCommentaryListeners();
const unsubscribeSummaries = registerSummaryListeners();
const stopSimulator = startAutoSimulator();

server.listen(env.port, () => {
  console.log(`Krikbuzz server listening on http://localhost:${env.port}`);
  console.log(`WebSocket stream ready on ws://localhost:${env.port}/ws?matchId=demo`);
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  stopSimulator();
  unsubscribePredictions();
  unsubscribeCommentary();
  unsubscribeSummaries();
  wsServer.close();
  server.close(async () => {
    await closeBus();
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));