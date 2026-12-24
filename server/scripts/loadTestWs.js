import WebSocket from 'ws';
import { env } from '../src/config/env.js';

const API_URL = (process.env.API_URL || `http://localhost:${env.port}`).replace(/\/$/, '');
const WS_URL = (process.env.WS_URL || `ws://localhost:${env.port}`).replace(/\/$/, '');
const MATCH_ID = process.env.MATCH_ID || 'demo';
const CLIENT_COUNT = Number(process.env.CLIENTS || 50);
const DROP_COUNT = Math.min(Number(process.env.DROP_COUNT || 15), CLIENT_COUNT - 1);
const PHASE1_BALLS = Number(process.env.PHASE1_BALLS || 5);
const PHASE2_BALLS = Number(process.env.PHASE2_BALLS || 3);
const PHASE3_BALLS = Number(process.env.PHASE3_BALLS || 2);
const MAX_LATENCY_MS = Number(process.env.MAX_LATENCY_MS || 1000);

async function httpJson(url, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`${method} ${url} failed (${res.status}): ${data.error || res.statusText}`);
  }
  return data;
}

function connectClient(id, since, ballStartTimes, latencySamples) {
  return new Promise((resolve, reject) => {
    const url = `${WS_URL}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`;
    // Intentionally NO auth token to verify public watching
    const ws = new WebSocket(url);

    const state = {
      id,
      ws,
      seqs: [],
      seen: new Set(),
      duplicates: 0,
      outOfOrder: 0,
      lastSeq: since,
      synced: false,
      connected: false,
      onBall: null,
      onSync: null,
    };

    const timer = setTimeout(() => {
      if (!state.connected) {
        ws.terminate();
        reject(new Error(`Client ${id} timed out connecting to ${url}`));
      }
    }, 10_000);

    ws.on('open', () => {
      state.connected = true;
      clearTimeout(timer);
      resolve(state);
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      if (!state.connected) reject(err);
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball' && !Number.isInteger(msg.seq)) throw new Error('ball message without top-level seq');
      if (msg.type === 'ball' && msg.ball) {
        const seq = msg.ball.seq;
        if (state.seen.has(seq)) {
          state.duplicates += 1;
        } else {
          state.seen.add(seq);
        }
        if (seq <= state.lastSeq) {
          state.outOfOrder += 1;
        }
        state.lastSeq = Math.max(state.lastSeq, seq);
        state.seqs.push(seq);

        if (!msg.replay && msg.timestamp) {
          const sentAt = Date.parse(msg.timestamp);
          if (Number.isFinite(sentAt)) {
            latencySamples.push(Math.max(0, Date.now() - sentAt));
          }
        } else if (!msg.replay && ballStartTimes.has(seq)) {
          latencySamples.push(Math.max(0, Date.now() - ballStartTimes.get(seq)));
        }

        state.onBall?.(seq, msg);
      } else if (msg.type === 'sync_complete') {
        state.synced = true;
        state.onSync?.(msg);
      }
    });
  });
}

function closeClient(state) {
  return new Promise((resolve) => {
    if (state.ws.readyState === WebSocket.CLOSED) return resolve();
    state.ws.once('close', resolve);
    state.ws.close();
  });
}

function waitForSeq(clients, targetSeq, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const missing = clients.filter((c) => !c.seen.has(targetSeq));
      if (missing.length === 0) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(
          new Error(`Timed out waiting for seq=${targetSeq}; ${missing.length} clients missing it`),
        );
      }
      setTimeout(check, 20);
    };
    check();
  });
}

function waitForSync(clients, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const pending = clients.filter((c) => !c.synced);
      if (pending.length === 0) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timed out waiting for sync_complete on ${pending.length} clients`));
      }
      setTimeout(check, 25);
    };
    check();
  });
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function simulateOne(token, ballStartTimes) {
  const res = await httpJson(`${API_URL}/api/matches/${MATCH_ID}/simulate`, {
    method: 'POST',
    body: { count: 1 },
    token,
  });
  const seq = res.ball.seq;
  // Measure broadcast delivery latency from simulate response completion
  ballStartTimes.set(seq, Date.now());
  return seq;
}

async function run() {
  if (!env.adminEmail || !env.adminPassword) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env (or env vars).');
  }

  console.log(`Target: ${API_URL} / ${WS_URL} (match=${MATCH_ID}, clients=${CLIENT_COUNT})`);

  const loginData = await httpJson(`${API_URL}/api/auth/login`, {
    method: 'POST',
    body: { email: env.adminEmail, password: env.adminPassword },
  });
  const adminToken = loginData.token;

  const initialSummary = await httpJson(`${API_URL}/api/matches/${MATCH_ID}`);
  const startSeq = initialSummary.lastSeq || 0;
  console.log(`Starting from seq=${startSeq}`);

  const ballStartTimes = new Map();
  const latencySamples = [];
  const expectedSeqs = [];

  // Connect all 50 unauthenticated watchers
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) =>
      connectClient(i + 1, startSeq, ballStartTimes, latencySamples)),
  );
  await waitForSync(clients);
  console.log(`Connected and synced ${clients.length} unauthenticated WS clients.`);

  // Phase 1: all clients live
  for (let i = 0; i < PHASE1_BALLS; i += 1) {
    const seq = await simulateOne(adminToken, ballStartTimes);
    expectedSeqs.push(seq);
    await waitForSeq(clients, seq);
  }
  console.log(`Phase 1 complete: ${PHASE1_BALLS} live balls delivered to all ${CLIENT_COUNT} clients.`);

  // Disconnect subset mid-match
  const dropped = clients.slice(0, DROP_COUNT);
  const stayed = clients.slice(DROP_COUNT);
  const dropSeqs = dropped.map((c) => c.lastSeq);
  await Promise.all(dropped.map(closeClient));
  console.log(`Disconnected ${DROP_COUNT} clients at seq=${dropSeqs[0]}.`);

  // Phase 2: simulate while dropped clients are offline
  for (let i = 0; i < PHASE2_BALLS; i += 1) {
    const seq = await simulateOne(adminToken, ballStartTimes);
    expectedSeqs.push(seq);
    await waitForSeq(stayed, seq);
  }
  console.log(`Phase 2 complete: ${PHASE2_BALLS} balls delivered to ${stayed.length} connected clients.`);

  // Reconnect dropped clients with since=<lastSeq>
  const reconnected = await Promise.all(
    dropped.map((oldState, idx) =>
      connectClient(oldState.id, dropSeqs[idx], ballStartTimes, latencySamples)),
  );
  await waitForSync(reconnected);
  console.log(`Reconnected ${reconnected.length} clients with since=N and completed replay.`);

  // Phase 3: simulate live balls after reconnect
  const allLive = [...reconnected, ...stayed];
  for (let i = 0; i < PHASE3_BALLS; i += 1) {
    const seq = await simulateOne(adminToken, ballStartTimes);
    expectedSeqs.push(seq);
    await waitForSeq(allLive, seq);
  }
  console.log(`Phase 3 complete: ${PHASE3_BALLS} live balls delivered to all ${allLive.length} clients.`);

  // Recompute full audit across all 50 clients
  let totalGaps = 0;
  let totalDuplicates = 0;
  let totalOutOfOrder = 0;

  const finalAuditClients = [
    ...reconnected.map((rec, idx) => ({
      id: rec.id,
      seqs: [...dropped[idx].seqs, ...rec.seqs],
      seen: new Set([...dropped[idx].seen, ...rec.seen]),
    })),
    ...stayed.map((c) => ({ id: c.id, seqs: c.seqs, seen: c.seen })),
  ];

  for (const client of finalAuditClients) {
    for (const seq of expectedSeqs) {
      if (!client.seen.has(seq)) totalGaps += 1;
    }
    const seen = new Set();
    let prevSeq = startSeq;
    for (const seq of client.seqs) {
      if (seen.has(seq)) totalDuplicates += 1;
      seen.add(seq);
      if (seq <= prevSeq) totalOutOfOrder += 1;
      prevSeq = Math.max(prevSeq, seq);
    }
  }

  const maxLatency = latencySamples.length ? Math.max(...latencySamples) : 0;
  const p95Latency = percentile(latencySamples, 95);
  const avgLatency = latencySamples.length
    ? Math.round(latencySamples.reduce((a, b) => a + b, 0) / latencySamples.length)
    : 0;

  await Promise.all(allLive.map(closeClient));

  console.log('\n--- Load Test Summary ---');
  console.log(`Clients:       ${CLIENT_COUNT} (${DROP_COUNT} disconnected & reconnected with since=N)`);
  console.log(`Balls tested:  ${expectedSeqs.length} (seq ${expectedSeqs[0]}..${expectedSeqs[expectedSeqs.length - 1]})`);
  console.log(`Gaps:          ${totalGaps}`);
  console.log(`Duplicates:    ${totalDuplicates}`);
  console.log(`Out-of-order:  ${totalOutOfOrder}`);
  console.log(`Latency (ms):  avg=${avgLatency}, p95=${p95Latency}, max=${maxLatency} (limit=${MAX_LATENCY_MS})`);

  if (totalGaps > 0 || totalDuplicates > 0 || totalOutOfOrder > 0 || maxLatency > MAX_LATENCY_MS) {
    console.error('FAILED load test assertions.');
    process.exit(1);
  }

  console.log('PASSED all realtime & reconnect assertions!');
}

run().catch((err) => {
  console.error('Load test failed:', err.message);
  process.exit(1);
});