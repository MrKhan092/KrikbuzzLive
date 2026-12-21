import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkMessageSafety, createSlidingWindowLimiter } from './chatSafety.js';

describe('checkMessageSafety', () => {
  it('allows normal cricket chat including words with substrings like class/pass', () => {
    assert.equal(checkMessageSafety('What a classic cover drive!').safe, true);
    assert.equal(checkMessageSafety('Pass the strike to Kohli, 6 incoming').safe, true);
    assert.equal(checkMessageSafety('Great bowling spell from Bumrah').safe, true);
  });

  it('rejects abusive content and common obfuscations', () => {
    assert.equal(checkMessageSafety('you are an idiot').safe, false);
    assert.equal(checkMessageSafety('what the fuck').safe, false);
    assert.equal(checkMessageSafety('f u c k this umpire').safe, false);
    assert.equal(checkMessageSafety('total bullsh1t decision').safe, false);
    assert.equal(checkMessageSafety('shut up b*tch').safe, false);
  });
});

describe('createSlidingWindowLimiter', () => {
  it('allows at most 5 messages per 10 seconds and recovers after the window', () => {
    const limiter = createSlidingWindowLimiter({ max: 5, windowMs: 10_000 });
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      const res = limiter.check('user-1', t0 + i * 500);
      assert.equal(res.allowed, true);
    }

    const blocked = limiter.check('user-1', t0 + 3_000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterMs > 0);

    // Different user is independent
    assert.equal(limiter.check('user-2', t0 + 3_000).allowed, true);

    // After 10s past the first message, user-1 is allowed again
    const recovered = limiter.check('user-1', t0 + 10_001);
    assert.equal(recovered.allowed, true);
  });
});
