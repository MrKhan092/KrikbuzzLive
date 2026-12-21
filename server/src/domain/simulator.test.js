import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTING_LINEUP,
  BOWLING_ATTACK,
  deriveCreaseState,
  generateNextBallSpec,
  isLoopComplete,
} from './simulator.js';

function makeBall(overrides) {
  return {
    seq: 1,
    over_number: 1,
    ball_in_over: 1,
    batsman: BATTING_LINEUP[0],
    non_striker: BATTING_LINEUP[1],
    bowler: BOWLING_ATTACK[0],
    outcome: 'dot',
    runs_off_bat: 0,
    extras: 0,
    extra_type: null,
    is_legal_ball: true,
    is_wicket: false,
    wicket_type: null,
    dismissed_batter: null,
    ...overrides,
  };
}

describe('deriveCreaseState', () => {
  it('starts with openers, first bowler, over 1 ball 1', () => {
    const state = deriveCreaseState([]);
    assert.equal(state.striker, BATTING_LINEUP[0]);
    assert.equal(state.nonStriker, BATTING_LINEUP[1]);
    assert.equal(state.bowler, BOWLING_ATTACK[0]);
    assert.equal(state.overNumber, 1);
    assert.equal(state.ballInOver, 1);
  });

  it('rotates strike on odd runs and swaps at end of over, ignoring wides for over count', () => {
    const balls = [
      makeBall({ seq: 1, outcome: '1', runs_off_bat: 1 }),
      makeBall({ seq: 2, outcome: 'wide', extras: 1, extra_type: 'wide', is_legal_ball: false }),
    ];
    const midOver = deriveCreaseState(balls);
    assert.equal(midOver.striker, BATTING_LINEUP[1]);
    assert.equal(midOver.nonStriker, BATTING_LINEUP[0]);
    assert.equal(midOver.overNumber, 1);
    assert.equal(midOver.ballInOver, 2); // wide did not advance ballInOver

    const fullOver = [
      ...balls,
      makeBall({ seq: 3, outcome: 'dot' }),
      makeBall({ seq: 4, outcome: 'dot' }),
      makeBall({ seq: 5, outcome: 'dot' }),
      makeBall({ seq: 6, outcome: 'dot' }),
      makeBall({ seq: 7, outcome: 'dot' }),
    ];
    const nextOver = deriveCreaseState(fullOver);
    assert.equal(nextOver.overNumber, 2);
    assert.equal(nextOver.ballInOver, 1);
    assert.equal(nextOver.bowler, BOWLING_ATTACK[1]);
    // Swapped back at end of over
    assert.equal(nextOver.striker, BATTING_LINEUP[0]);
  });

  it('brings in the next batter on a wicket', () => {
    const balls = [
      makeBall({
        seq: 1,
        outcome: 'wicket',
        is_wicket: true,
        wicket_type: 'caught',
        dismissed_batter: BATTING_LINEUP[0],
      }),
    ];
    const state = deriveCreaseState(balls);
    assert.equal(state.striker, BATTING_LINEUP[2]);
    assert.equal(state.nonStriker, BATTING_LINEUP[1]);
  });
});

describe('generateNextBallSpec', () => {
  it('produces valid ball specs for every outcome range', () => {
    const validOutcomes = new Set(['dot', '1', '2', '3', '4', '6', 'wicket', 'wide', 'no_ball']);
    const sampleRngValues = [0, 0.29, 0.6, 0.69, 0.72, 0.85, 0.9, 0.95, 0.99];
    for (const v of sampleRngValues) {
      const spec = generateNextBallSpec([], () => v);
      assert.ok(validOutcomes.has(spec.outcome));
      assert.ok(spec.overNumber >= 1);
      assert.ok(spec.ballInOver >= 1 && spec.ballInOver <= 6);
      if (spec.outcome === 'wide' || spec.outcome === 'no_ball') {
        assert.equal(spec.isLegalBall, false);
        assert.ok(spec.extras >= 1);
      } else {
        assert.equal(spec.isLegalBall, true);
      }
      if (spec.outcome === 'wicket') {
        assert.equal(spec.isWicket, true);
        assert.ok(spec.wicketType);
        assert.ok(spec.dismissedBatter);
      }
    }
  });
});

describe('isLoopComplete', () => {
  it('detects completion by overs or wickets', () => {
    const match = { total_overs: 20, max_wickets: 10 };
    assert.equal(isLoopComplete({ completedOvers: 19, wickets: 9 }, match), false);
    assert.equal(isLoopComplete({ completedOvers: 20, wickets: 4 }, match), true);
    assert.equal(isLoopComplete({ completedOvers: 12, wickets: 10 }, match), true);
  });
});
