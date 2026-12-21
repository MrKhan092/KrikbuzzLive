import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateScoreboard } from './scoreboard.js';
import { buildGroundedAnswerPlan } from './matchQA.js';

const match = {
  id: 'demo',
  battingTeam: 'Mumbai Meteors',
  bowlingTeam: 'Delhi Dynamos',
  loopNumber: 1,
};

const sampleBalls = [
  {
    seq: 1,
    over_number: 1,
    ball_in_over: 1,
    batsman: 'Virat Kohli',
    bowler: 'Mitchell Starc',
    outcome: '6',
    runs_off_bat: 6,
    extras: 0,
    is_legal_ball: true,
  },
  {
    seq: 2,
    over_number: 1,
    ball_in_over: 2,
    batsman: 'Rohit Sharma',
    bowler: 'Mitchell Starc',
    outcome: 'wide',
    runs_off_bat: 0,
    extras: 1,
    extra_type: 'wide',
    is_legal_ball: false,
  },
  {
    seq: 3,
    over_number: 1,
    ball_in_over: 2,
    batsman: 'Rohit Sharma',
    bowler: 'Mitchell Starc',
    outcome: 'wicket',
    runs_off_bat: 0,
    extras: 0,
    is_legal_ball: true,
    is_wicket: true,
    wicket_type: 'bowled',
    dismissed_batter: 'Rohit Sharma',
  },
];

describe('buildGroundedAnswerPlan', () => {
  const scoreboard = calculateScoreboard(sampleBalls);

  it('answers top scorer, best bowler, extras, score, and over queries from DB stats', () => {
    const top = buildGroundedAnswerPlan('Who is the top scorer?', { match, scoreboard });
    assert.equal(top.known, true);
    assert.equal(top.intent, 'top_scorer');
    assert.equal(top.facts.name, 'Virat Kohli');
    assert.equal(top.facts.runs, 6);

    const bowler = buildGroundedAnswerPlan('Who took the most wickets?', { match, scoreboard });
    assert.equal(bowler.known, true);
    assert.equal(bowler.facts.name, 'Mitchell Starc');
    assert.equal(bowler.facts.wickets, 1);

    const extras = buildGroundedAnswerPlan('How many wides or extras?', { match, scoreboard });
    assert.equal(extras.known, true);
    assert.equal(extras.facts.total, 1);
    assert.equal(extras.facts.wides, 1);

    const over1 = buildGroundedAnswerPlan('How many runs in over 1?', { match, scoreboard });
    assert.equal(over1.known, true);
    assert.equal(over1.facts.runs, 7);

    const kohli = buildGroundedAnswerPlan('How is Kohli doing?', { match, scoreboard });
    assert.equal(kohli.known, true);
    assert.equal(kohli.facts.batting.runs, 6);
  });

  it('refuses out-of-scope or unknown questions without guessing', () => {
    const weather = buildGroundedAnswerPlan('What is the weather tomorrow?', { match, scoreboard });
    assert.equal(weather.known, false);
    assert.equal(weather.intent, 'unknown');

    const emptyTop = buildGroundedAnswerPlan('Who is the top scorer?', {
      match,
      scoreboard: calculateScoreboard([]),
    });
    assert.equal(emptyTop.known, false);

    const random = buildGroundedAnswerPlan('Tell me a joke about bananas', { match, scoreboard });
    assert.equal(random.known, false);

    const missingOver = buildGroundedAnswerPlan('How many runs in over 15?', { match, scoreboard });
    assert.equal(missingOver.known, false);
  });
});
