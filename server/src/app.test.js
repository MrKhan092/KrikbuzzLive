import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import app from './app.js';
import { env } from './config/env.js';
import { signToken } from './utils/jwt.js';
import { attachWebSocketServer } from './ws/wsServer.js';

let server;
let wsHandle;
let baseUrl;
let wsUrl;
let fanToken;
let prevSecret;

before(async () => {
  prevSecret = env.jwtSecret;
  env.jwtSecret = 'integration-unit-test-secret';
  fanToken = signToken({
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test Fan',
    email: 'fan@example.com',
    role: 'fan',
  });

  server = http.createServer(app);
  wsHandle = attachWebSocketServer(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
  wsUrl = `ws://127.0.0.1:${port}`;
});

after(async () => {
  env.jwtSecret = prevSecret;
  wsHandle.close();
  await new Promise((resolve) => server.close(resolve));
});

describe('HTTP app guards and contracts', () => {
  it('serves /api/health and returns 404 on unknown routes', async () => {
    const okRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.status, 'ok');

    const missRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(missRes.status, 404);
  });

  it('rejects unauthenticated and fan access to admin simulate endpoint', async () => {
    const noAuth = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: 1 }),
    });
    assert.equal(noAuth.status, 401);

    const fanRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ count: 1 }),
    });
    assert.equal(fanRes.status, 403);
  });

  it('rejects invalid since query param and malformed JSON', async () => {
    const badSince = await fetch(`${baseUrl}/api/matches/demo/balls?since=-5`);
    assert.equal(badSince.status, 400);

    const badJson = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJson.status, 400);
  });

  it('rejects abusive chat with 422 before hitting the DB', async () => {
    const res = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ text: 'what a bullsh1t decision' }),
    });
    assert.equal(res.status, 422);
  });

  it('allows unauthenticated WebSocket connections and rejects invalid since', async () => {
    const connected = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}/ws?matchId=demo`);
      ws.once('message', (data) => {
        ws.close();
        resolve(JSON.parse(data.toString()));
      });
      ws.once('error', reject);
    });
    assert.equal(connected.type, 'connected');
    assert.equal(connected.matchId, 'demo');

    const closeCode = await new Promise((resolve) => {
      const ws = new WebSocket(`${wsUrl}/ws?matchId=demo&since=-2`);
      ws.once('close', (code) => resolve(code));
    });
    assert.equal(closeCode, 1008);
  });
});