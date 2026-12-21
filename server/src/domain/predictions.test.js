import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bucketForRuns, isOverLocked, scorePrediction } from './predictions.js';

describe('bucketForRuns', () => {
  it('maps boundary run totals into the right buckets', () => {
    assert.equal(bucketForRuns(0), '0-5');
    assert.equal(bucketForRuns(5), '0-5');
    assert.equal(bucketForRuns(6), '6-10');
    assert.equal(bucketForRuns(10), '6-10');
    assert.equal(bucketForRuns(11), '11+');
    assert.equal(bucketForRuns(24), '11+');
  });
});

describe('scorePrediction', () => {
  it('awards 10 for exact match, 3 for near miss, and 0 for opposite bucket', () => {
    assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
    assert.deepEqual(scorePrediction('0-5', 6), { actualBucket: '6-10', points: 3 });
    assert.deepEqual(scorePrediction('0-5', 11), { actualBucket: '11+', points: 0 });

    assert.deepEqual(scorePrediction('6-10', 8), { actualBucket: '6-10', points: 10 });
    assert.deepEqual(scorePrediction('6-10', 3), { actualBucket: '0-5', points: 3 });
    assert.deepEqual(scorePrediction('6-10', 14), { actualBucket: '11+', points: 3 });

    assert.deepEqual(scorePrediction('11+', 15), { actualBucket: '11+', points: 10 });
    assert.deepEqual(scorePrediction('11+', 9), { actualBucket: '6-10', points: 3 });
    assert.deepEqual(scorePrediction('11+', 2), { actualBucket: '0-5', points: 0 });
  });
});

describe('isOverLocked', () => {
  it('locks over N as soon as its first delivery (even a wide) is bowled', () => {
    const balls = [
      { over_number: 1, ball_in_over: 1 },
      { over_number: 1, ball_in_over: 6 },
    ];
    assert.equal(isOverLocked(balls, 1), true);
    assert.equal(isOverLocked(balls, 2), false);

    // Wide bowled as the very first delivery of over 2 immediately locks over 2
    const withOver2Wide = [
      ...balls,
      { over_number: 2, ball_in_over: 1, extra_type: 'wide', is_legal_ball: false },
    ];
    assert.equal(isOverLocked(withOver2Wide, 2), true);
    assert.equal(isOverLocked(withOver2Wide, 3), false);
  });
});
