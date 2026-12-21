import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderedReplayDelivery, parseConnectionParams } from './wsServer.js';

describe('parseConnectionParams', () => {
  it('parses matchId and optional since query param without requiring a token', () => {
    const a = parseConnectionParams('/ws?matchId=demo&since=40');
    assert.equal(a.matchId, 'demo');
    assert.equal(a.since, 40);
    assert.equal(a.invalidSince, false);

    const b = parseConnectionParams('/ws/matches/demo?since=0');
    assert.equal(b.matchId, 'demo');
    assert.equal(b.since, 0);

    const c = parseConnectionParams('/ws');
    assert.equal(c.matchId, 'demo');
    assert.equal(c.since, null);

    const bad = parseConnectionParams('/ws?since=-1');
    assert.equal(bad.invalidSince, true);
  });
});

describe('buildOrderedReplayDelivery', () => {
  it('deduplicates and orders replayed balls followed by live buffered events', () => {
    const replayed = [
      { seq: 42 },
      { seq: 40 }, // already seen, must be skipped
      { seq: 41 },
      { seq: 43 },
    ];
    const queuedLive = [
      { type: 'ball', ball: { seq: 43 } }, // overlaps replay, must be deduplicated
      { type: 'ball', ball: { seq: 45 } },
      { type: 'ball', ball: { seq: 44 } },
    ];

    const result = buildOrderedReplayDelivery(40, replayed, queuedLive);
    assert.deepEqual(
      result.toSend.map((item) => item.seq),
      [41, 42, 43, 44, 45],
    );
    assert.deepEqual(
      result.toSend.map((item) => item.kind),
      ['replay', 'replay', 'replay', 'live', 'live'],
    );
    assert.equal(result.lastSeq, 45);
  });
});
