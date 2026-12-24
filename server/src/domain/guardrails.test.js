import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildGroundedAnswerPlan, numbersAreGrounded } from './matchQA.js';
import { nextPredictableOver } from './predictions.js';
import { calculateScoreboard } from './scoreboard.js';
import { checkMessageSafety } from './chatSafety.js';
import { isAbusiveByAI } from '../services/moderationService.js';

const scoreboard = calculateScoreboard([
  { seq: 1, over_number: 1, ball_in_over: 1, batsman: 'Virat Kohli', bowler: 'Mitchell Starc', outcome: '4', runs_off_bat: 4 },
]);
const match = { battingTeam: 'A', bowlingTeam: 'B', loopNumber: 1 };
const ask = (q) => buildGroundedAnswerPlan(q, { match, scoreboard });

describe('grounded answers', () => {
  it('refuses unknown players and facts that are not in the data', () => {
    for (const q of ['How many runs did Dhoni score?', 'What is the required run rate?', 'Who is the captain?', 'What was the score in the last match?']) {
      assert.equal(ask(q).known, false, q);
    }
  });

  it('never answers a player question with team totals', () => {
    assert.match(ask('How many wickets did Kohli take?').fallbackAnswer, /has not bowled/);
    assert.equal(ask('How many sixes did Kohli hit?').intent, 'player_stats');
  });

  it('rejects generated text with numbers that are not in the facts', () => {
    assert.equal(numbersAreGrounded('Kohli has 4 runs', { runs: 4 }), true);
    assert.equal(numbersAreGrounded('Kohli has 40 runs', { runs: 4 }), false);
  });
});

describe('next over rule', () => {
  const base = { loopNumber: 2, highestStartedOver: 3, inningsOver: false, totalOvers: 20 };
  it('opens only the following over', () => {
    assert.deepEqual(nextPredictableOver(base), { loopNumber: 2, overNumber: 4 });
    assert.equal(nextPredictableOver({ ...base, highestStartedOver: 20 }).overNumber, null);
    assert.deepEqual(nextPredictableOver({ ...base, inningsOver: true }), { loopNumber: 3, overNumber: 1 });
  });
});

describe('moderation', () => {
  it('blocks threats with the word list and follows the AI verdict', async () => {
    assert.equal(checkMessageSafety('you are useless trash, go die').safe, false);
    assert.equal(await isAbusiveByAI('x', async () => 'BLOCK'), true);
    assert.equal(await isAbusiveByAI('x', async () => 'ALLOW'), false);
    assert.equal(await isAbusiveByAI('x', async () => { throw new Error('down'); }), false);
  });
});