import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateScoreboard, formatOvers } from './scoreboard.js';

function makeBall(overrides) {
  return {
    seq: 1,
    match_id: 'demo',
    loop_number: 1,
    over_number: 1,
    ball_in_over: 1,
    batsman: 'Rohit',
    non_striker: 'Gill',
    bowler: 'Starc',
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

describe('formatOvers', () => {
  it('formats legal ball counts as X.Y', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(7), '1.1');
    assert.equal(formatOvers(120), '20.0');
  });
});

describe('calculateScoreboard', () => {
  it('returns an empty scoreboard when no balls have been bowled', () => {
    const board = calculateScoreboard([]);
    assert.equal(board.runs, 0);
    assert.equal(board.wickets, 0);
    assert.equal(board.legalBalls, 0);
    assert.equal(board.overs, '0.0');
    assert.equal(board.currentOverNumber, 1);
    assert.equal(board.runRate, 0);
    assert.equal(board.lastSeq, 0);
    assert.equal(board.topScorer, null);
    assert.equal(board.bestBowler, null);
  });

  it('adds wides and no-balls to runs without counting toward the over', () => {
    const balls = [
      makeBall({ seq: 1, ball_in_over: 1, outcome: '4', runs_off_bat: 4 }),
      makeBall({
        seq: 2,
        ball_in_over: 2,
        outcome: 'wide',
        runs_off_bat: 0,
        extras: 1,
        extra_type: 'wide',
        is_legal_ball: false,
      }),
      makeBall({
        seq: 3,
        ball_in_over: 2,
        outcome: 'no_ball',
        runs_off_bat: 4,
        extras: 1,
        extra_type: 'no_ball',
        is_legal_ball: false,
      }),
      makeBall({ seq: 4, ball_in_over: 2, outcome: '6', runs_off_bat: 6 }),
    ];

    const board = calculateScoreboard(balls);
    assert.equal(board.runs, 16); // 4 + 1(wd) + (4+1 nb) + 6
    assert.equal(board.legalBalls, 2);
    assert.equal(board.totalDeliveries, 4);
    assert.equal(board.overs, '0.2');
    assert.equal(board.currentOverNumber, 1);
    assert.deepEqual(board.extras, { total: 2, wides: 1, noBalls: 1 });
    assert.deepEqual(board.boundaries, { fours: 2, sixes: 1 });
    assert.equal(board.batting[0].runs, 14);
    assert.equal(board.batting[0].balls, 3); // wide excluded, no-ball included
    assert.equal(board.bowling[0].overs, '0.2');
    assert.equal(board.bowling[0].runsConceded, 16);
    assert.equal(board.bowling[0].wides, 1);
    assert.equal(board.bowling[0].noBalls, 1);
    assert.equal(board.overSummaries[0].isComplete, false);
    assert.equal(board.overSummaries[0].runs, 16);
    assert.deepEqual(board.overSummaries[0].badges, ['4', 'WD', '4+NB', '6']);
  });

  it('rolls over to the next over after 6 legal balls and handles wickets', () => {
    const balls = [
      makeBall({ seq: 1, over_number: 1, ball_in_over: 1, outcome: 'dot' }),
      makeBall({ seq: 2, over_number: 1, ball_in_over: 2, outcome: '1', runs_off_bat: 1 }),
      makeBall({ seq: 3, over_number: 1, ball_in_over: 3, outcome: '2', runs_off_bat: 2, batsman: 'Gill' }),
      makeBall({
        seq: 4,
        over_number: 1,
        ball_in_over: 4,
        outcome: 'wicket',
        batsman: 'Gill',
        is_wicket: true,
        wicket_type: 'caught',
      }),
      makeBall({ seq: 5, over_number: 1, ball_in_over: 5, outcome: 'dot', batsman: 'Kohli' }),
      makeBall({ seq: 6, over_number: 1, ball_in_over: 6, outcome: '4', runs_off_bat: 4, batsman: 'Kohli' }),
      makeBall({
        seq: 7,
        over_number: 2,
        ball_in_over: 1,
        bowler: 'Bumrah',
        batsman: 'Rohit',
        outcome: 'wicket',
        is_wicket: true,
        wicket_type: 'run_out',
        dismissed_batter: 'Kohli',
      }),
    ];

    // Pass unsorted to confirm seq sorting works
    const board = calculateScoreboard([...balls].reverse());
    assert.equal(board.runs, 7);
    assert.equal(board.wickets, 2);
    assert.equal(board.legalBalls, 7);
    assert.equal(board.overs, '1.1');
    assert.equal(board.completedOvers, 1);
    assert.equal(board.currentOverNumber, 2);
    assert.equal(board.lastSeq, 7);
    assert.equal(board.runRate, 6);
    assert.equal(board.overSummaries[0].isComplete, true);
    assert.equal(board.overSummaries[0].runs, 7);
    assert.equal(board.overSummaries[1].isComplete, false);
    assert.equal(board.topScorer.name, 'Kohli');
    assert.equal(board.topScorer.runs, 4);
    assert.equal(board.topScorer.out, true);
    assert.equal(board.bestBowler.name, 'Starc');
    assert.equal(board.bestBowler.wickets, 1);
    const bumrah = board.bowling.find((b) => b.name === 'Bumrah');
    assert.equal(bumrah.wickets, 0); // run_out is not credited to bowler
    assert.equal(board.biggestOver.overNumber, 1);
  });
});
