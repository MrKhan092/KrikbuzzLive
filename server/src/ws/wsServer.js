import { WebSocket, WebSocketServer } from 'ws';
import { onBallSimulated } from '../services/matchService.js';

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

function parseConnectionParams(reqUrl = '/') {
  const url = new URL(reqUrl, 'http://localhost');
  const pathMatch = url.pathname.match(/^\/ws\/matches\/([^/]+)\/?$/);
  const matchId = pathMatch?.[1] || url.searchParams.get('matchId') || 'demo';
  return {
    pathname: url.pathname,
    matchId,
    url,
  };
}

function isSupportedWsPath(pathname) {
  return pathname === '/ws'
    || pathname === '/'
    || /^\/ws\/matches\/[^/]+\/?$/.test(pathname);
}

export function broadcastToMatch(matchId, payload) {
  const group = clientsByMatch.get(matchId);
  if (!group || group.size === 0) return 0;

  const message = JSON.stringify(payload);
  let sent = 0;

  for (const client of group) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
      sent += 1;
    }
  }

  return sent;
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

export function attachWebSocketServer(server) {
  const wss = new WebSocketServer({ noServer: true });

  const unsubscribeBall = onBallSimulated((event) => {
    broadcastToMatch(event.match.id, {
      type: 'ball',
      matchId: event.match.id,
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
    const { matchId } = parseConnectionParams(req.url);
    ws.isAlive = true;
    ws.matchId = matchId;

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

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'connected',
        matchId,
        timestamp: new Date().toISOString(),
      }));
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
