import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { env } from '../src/config/env.js';

const API_URL = (process.env.API_URL || `http://localhost:${env.port}`).replace(/\/$/, '');
const WS_URL = (process.env.WS_URL || `ws://localhost:${env.port}`).replace(/\/$/, '');
const MATCH_ID = process.env.MATCH_ID || 'demo';

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

async function run() {
  if (!env.adminEmail || !env.adminPassword) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env (or env vars).');
  }

  console.log(`Running live integration tests against ${API_URL}...`);

  // 1. Health
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  console.log('✓ /api/health');

  // 2. Signup forces role=fan even when role=admin is supplied
  const stamp = Date.now();
  const fanEmail = `integration-${stamp}@example.com`;
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: {
      name: 'Integration Fan',
      email: fanEmail,
      password: 'TestPassword123!',
      role: 'admin',
    },
  });
  assert.equal(signup.status, 201);
  assert.equal(signup.data.user.role, 'fan');
  const fanToken = signup.data.token;
  console.log('✓ signup forces fan role');

  // 3. Admin login
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: env.adminEmail, password: env.adminPassword },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');
  const adminToken = adminLogin.data.token;
  console.log('✓ admin login');

  // 4. Auth/role enforcement on simulate
  assert.equal((await req(`/api/matches/${MATCH_ID}/simulate`, { method: 'POST' })).status, 401);
  assert.equal((await req(`/api/matches/${MATCH_ID}/simulate`, { method: 'POST', token: fanToken })).status, 403);
  console.log('✓ simulate rejects unauthenticated (401) and fan (403)');

  // 5. Initial state & simulate 2 balls
  const before = await req(`/api/matches/${MATCH_ID}`);
  assert.equal(before.status, 200);
  const startSeq = before.data.lastSeq;

  const sim = await req(`/api/matches/${MATCH_ID}/simulate`, {
    method: 'POST',
    body: { count: 2 },
    token: adminToken,
  });
  assert.equal(sim.status, 201);
  assert.equal(sim.data.balls.length, 2);
  console.log(`✓ admin simulated 2 balls (seq ${sim.data.balls[0].seq}, ${sim.data.balls[1].seq})`);

  // 6. Full unpaginated feed after since
  const feed = await req(`/api/matches/${MATCH_ID}/balls?since=${startSeq}`);
  assert.equal(feed.status, 200);
  assert.ok(feed.data.balls.length >= 2);
  for (let i = 1; i < feed.data.balls.length; i += 1) {
    assert.ok(feed.data.balls[i].seq > feed.data.balls[i - 1].seq);
  }
  console.log('✓ ball feed returns all balls after since in strict order');

  // 7. Predictions locking & duplicate check
  const myPreds = await req(`/api/matches/${MATCH_ID}/predictions/me`, { token: fanToken });
  assert.equal(myPreds.status, 200);
  const startedOver = myPreds.data.highestStartedOver;
  if (startedOver >= 1) {
    const locked = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      body: { innings: 1, over: startedOver, bucket: '6-10' },
      token: fanToken,
    });
    assert.equal(locked.status, 409);
  }
  if (myPreds.data.nextOpenOver) {
    const pick = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      body: { innings: 1, over: myPreds.data.nextOpenOver, bucket: '6-10' },
      token: fanToken,
    });
    assert.equal(pick.status, 201);

    const dup = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      body: { innings: 1, over: myPreds.data.nextOpenOver, bucket: '0-5' },
      token: fanToken,
    });
    assert.equal(dup.status, 409);
  }
  assert.equal((await req(`/api/matches/${MATCH_ID}/leaderboard`)).status, 200);
  console.log('✓ prediction locking (409), duplicate check (409), leaderboard (200)');

  // 8. Chat moderation (422) and rate limit (429)
  const abusive = await req(`/api/matches/${MATCH_ID}/chat`, {
    method: 'POST',
    body: { text: 'total bullshit' },
    token: fanToken,
  });
  assert.equal(abusive.status, 422);

  for (let i = 1; i <= 5; i += 1) {
    const ok = await req(`/api/matches/${MATCH_ID}/chat`, {
      method: 'POST',
      body: { text: `Integration cheer ${i} (${stamp})` },
      token: fanToken,
    });
    assert.equal(ok.status, 201);
  }
  const limited = await req(`/api/matches/${MATCH_ID}/chat`, {
    method: 'POST',
    body: { text: 'Sixth message in 10s' },
    token: fanToken,
  });
  assert.equal(limited.status, 429);

  const chatHistory = await req(`/api/matches/${MATCH_ID}/chat?limit=50`);
  assert.equal(chatHistory.status, 200);
  assert.equal(
    chatHistory.data.messages.some((m) => m.body === 'total bullshit'),
    false,
  );
  console.log('✓ chat rejects abuse (422, not saved) and rate limits 6th msg (429)');

  // 9. Grounded AI Q&A
  const knownQ = await req(`/api/matches/${MATCH_ID}/ask`, {
    method: 'POST',
    body: { question: 'Who is the top scorer?' },
    token: fanToken,
  });
  assert.equal(knownQ.status, 200);
  assert.equal(knownQ.data.known, true);

  const unknownQ = await req(`/api/matches/${MATCH_ID}/ask`, {
    method: 'POST',
    body: { question: 'What is the weather tomorrow?' },
    token: fanToken,
  });
  assert.equal(unknownQ.status, 200);
  assert.equal(unknownQ.data.known, false);
  assert.equal(unknownQ.data.source, 'grounded_refusal');
  console.log('✓ grounded AI Q&A answers known facts and refuses unknown questions');

  // 10. Public summaries endpoint
  assert.equal((await req(`/api/matches/${MATCH_ID}/summaries`)).status, 200);
  console.log('✓ innings summaries endpoint');

  // 11. Unauthenticated WebSocket sync
  const wsMsgs = await new Promise((resolve, reject) => {
    const received = [];
    const ws = new WebSocket(`${WS_URL}/ws?matchId=${MATCH_ID}&since=${startSeq}`);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error('WS sync timed out'));
    }, 5000);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      received.push(msg);
      if (msg.type === 'sync_complete') {
        clearTimeout(timer);
        ws.close();
        resolve(received);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  assert.equal(wsMsgs[0].type, 'connected');
  assert.equal(wsMsgs[wsMsgs.length - 1].type, 'sync_complete');
  console.log('✓ public WebSocket replays missed balls and sends sync_complete');

  console.log('\nALL LIVE INTEGRATION TESTS PASSED!');
}

run().catch((err) => {
  console.error('Integration test failed:', err.message);
  process.exit(1);
});