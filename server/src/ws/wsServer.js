import { WebSocket, WebSocketServer } from 'ws';
import { getBallsSince, getMatchSummary, onBallSimulated } from '../services/matchService.js';
import { isBusEnabled, publish } from '../services/bus.js';

const HEARTBEAT_MS = 30_000;

/** @type {Map<string, Set<WebSocket>>} */
const clientsByMatch = new Map();

function addClient(matchId, ws) {
  if (!clientsByMatch.has(matchId)) {
    clientsByMatch.set(matchId, new Set());
  }
  clientsByMatch.get(matchId).add(ws);
}

function removeClient(matchId, ws) {
  const group = clientsByMatch.get(matchId);
  if (!group) return;
  group.delete(ws);
  if (group.size === 0) {
    clientsByMatch.delete(matchId);
  }
}

export function parseConnectionParams(reqUrl = '/') {
  const url = new URL(reqUrl, 'http://localhost');
  const pathMatch = url.pathname.match(/^\/ws\/matches\/([^/]+)\/?$/);
  const matchId = pathMatch?.[1] || url.searchParams.get('matchId') || 'demo';

  const rawSince = url.searchParams.get('since');
  let since = null;
  let invalidSince = false;
  if (rawSince !== null && rawSince !== '') {
    const parsed = Number(rawSince);
    if (!Number.isInteger(parsed) || parsed < 0) {
      invalidSince = true;
    } else {
      since = parsed;
    }
  }

  return {
    pathname: url.pathname,
    matchId,
    since,
    invalidSince,
    url,
  };
}

function isSupportedWsPath(pathname) {
  return pathname === '/ws'
    || pathname === '/'
    || /^\/ws\/matches\/[^/]+\/?$/.test(pathname);
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

/**
 * Pure helper: merges replayed balls and live-buffered events into a strictly
 * increasing, duplicate-free sequence list starting after `since`.
 */
export function buildOrderedReplayDelivery(since, replayedBalls = [], queuedLiveEvents = []) {
  let lastSeq = since;
  const toSend = [];

  const sortedReplay = [...replayedBalls].sort((a, b) => a.seq - b.seq);
  for (const ball of sortedReplay) {
    if (ball.seq > lastSeq) {
      lastSeq = ball.seq;
      toSend.push({ kind: 'replay', seq: ball.seq, ball });
    }
  }

  const sortedQueue = [...queuedLiveEvents].sort(
    (a, b) => (a.ball?.seq ?? 0) - (b.ball?.seq ?? 0),
  );
  for (const event of sortedQueue) {
    const seq = event.ball?.seq ?? 0;
    if (seq > lastSeq) {
      lastSeq = seq;
      toSend.push({ kind: 'live', seq, payload: event });
    }
  }

  return { toSend, lastSeq };
}

/** Sends to every fan, on this server and (with Redis) on all the others. */
export function broadcastToMatch(matchId, payload) {
  if (!isBusEnabled()) return deliverToMatch(matchId, payload);
  publish({ matchId, payload }).catch((err) => {
    console.error('Redis publish failed:', err.message);
    deliverToMatch(matchId, payload);
  });
  return 0;
}

// Messages from Redis are handled one at a time. If a ball number was skipped,
// the missing balls are read from the database first, so fans never see a gap.
const lastDelivered = new Map();
let busQueue = Promise.resolve();

export function receiveFromBus({ matchId, payload }) {
  busQueue = busQueue.then(async () => {
    if (payload.type === 'ball') {
      const last = lastDelivered.get(matchId);
      if (last !== undefined && payload.ball.seq > last + 1) {
        const feed = await getBallsSince(matchId, last);
        for (const ball of feed.balls) {
          if (ball.seq < payload.ball.seq) {
            deliverToMatch(matchId, { type: 'ball', seq: ball.seq, matchId, ball, replay: true });
          }
        }
      }
      lastDelivered.set(matchId, Math.max(last ?? 0, payload.ball.seq));
    }
    deliverToMatch(matchId, payload);
  }).catch((err) => console.error('Bus delivery failed:', err.message));
}

function deliverToMatch(matchId, payload) {
  const group = clientsByMatch.get(matchId);
  if (!group || group.size === 0) return 0;

  let sent = 0;

  for (const client of group) {
    if (client.readyState !== WebSocket.OPEN) continue;

    if (payload.type === 'ball' && payload.ball) {
      if (client.replaying) {
        client.replayQueue.push(payload);
        continue;
      }
      if (payload.ball.seq <= (client.lastSentSeq ?? -1)) {
        continue;
      }
      client.lastSentSeq = payload.ball.seq;
    }

    if (sendJson(client, payload)) {
      sent += 1;
    }
  }

  return sent;
}

/** True when someone may be watching. With Redis, fans can be on another server. */
export function hasViewers(matchId) {
  return isBusEnabled() || (clientsByMatch.get(matchId)?.size ?? 0) > 0;
}

export function getConnectionStats() {
  let total = 0;
  const byMatch = {};
  for (const [matchId, group] of clientsByMatch.entries()) {
    byMatch[matchId] = group.size;
    total += group.size;
  }
  return { total, byMatch };
}

async function replayMissedBalls(ws, matchId, since) {
  try {
    const [feed, summary] = await Promise.all([
      getBallsSince(matchId, since),
      getMatchSummary(matchId),
    ]);

    if (ws.readyState !== WebSocket.OPEN) return;

    const { toSend, lastSeq } = buildOrderedReplayDelivery(
      since,
      feed.balls,
      ws.replayQueue,
    );

    let replayedCount = 0;
    for (const item of toSend) {
      if (item.kind === 'replay') {
        sendJson(ws, {
          type: 'ball', seq: item.ball.seq,
          matchId,
          replay: true,
          ball: item.ball,
          timestamp: new Date().toISOString(),
        });
        replayedCount += 1;
      } else {
        sendJson(ws, item.payload);
      }
    }

    ws.lastSentSeq = lastSeq;
    ws.replayQueue = [];
    ws.replaying = false;

    sendJson(ws, {
      type: 'sync_complete',
      matchId,
      since,
      replayedCount,
      lastSeq: Math.max(lastSeq, summary.lastSeq || 0),
      match: summary.match,
      scoreboard: summary.scoreboard,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    ws.replaying = false;
    ws.replayQueue = [];
    const statusCode = err?.statusCode === 404 ? 1008 : 1011;
    sendJson(ws, { type: 'error', error: err.message || 'Replay failed' });
    ws.close(statusCode, 'Replay failed');
  }
}

export function attachWebSocketServer(server) {
  const wss = new WebSocketServer({ noServer: true });

  const unsubscribeBall = onBallSimulated((event) => {
    broadcastToMatch(event.match.id, {
      type: 'ball', seq: event.ball.seq,
      matchId: event.match.id,
      replay: false,
      match: event.match,
      ball: event.ball,
      scoreboard: event.scoreboard,
      loopRolledOver: event.loopRolledOver,
      timestamp: new Date().toISOString(),
    });
  });

  // Public upgrade: watching never requires an auth token
  server.on('upgrade', (req, socket, head) => {
    const { pathname } = parseConnectionParams(req.url);
    if (!isSupportedWsPath(pathname)) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const { matchId, since, invalidSince } = parseConnectionParams(req.url);

    if (invalidSince) {
      sendJson(ws, { type: 'error', error: 'since must be a non-negative integer' });
      ws.close(1008, 'Invalid since parameter');
      return;
    }

    ws.isAlive = true;
    ws.matchId = matchId;
    ws.replaying = since !== null;
    ws.replayQueue = [];
    ws.lastSentSeq = since !== null ? since : 0;

    addClient(matchId, ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      removeClient(matchId, ws);
    });

    ws.on('error', () => {
      removeClient(matchId, ws);
    });

    sendJson(ws, {
      type: 'connected',
      matchId,
      since,
      timestamp: new Date().toISOString(),
    });

    if (since !== null) {
      replayMissedBalls(ws, matchId, since);
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        removeClient(ws.matchId, ws);
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    wss,
    close() {
      clearInterval(heartbeat);
      unsubscribeBall();
      for (const ws of wss.clients) {
        ws.close(1001, 'Server shutting down');
      }
      clientsByMatch.clear();
      wss.close();
    },
  };
}