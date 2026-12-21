import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildFallbackInningsSummary } from './summaryService.js';

describe('buildFallbackInningsSummary', () => {
  it('builds an accurate recap strictly from the innings stats snapshot', () => {
    const summary = buildFallbackInningsSummary(
      {
        loopNumber: 2,
        runs: 168,
        wickets: 7,
        overs: '20.0',
        runRate: 8.4,
        topScorer: { name: 'Virat Kohli', runs: 64, balls: 41 },
        bestBowler: { name: 'Rashid Khan', wickets: 3, runsConceded: 24 },
        biggestOver: { overNumber: 18, runs: 19 },
      },
      { battingTeam: 'Mumbai Meteors' },
    );

    assert.match(summary, /Loop #2/);
    assert.match(summary, /168\/7/);
    assert.match(summary, /20\.0 overs/);
    assert.match(summary, /Virat Kohli/);
    assert.match(summary, /Rashid Khan/);
    assert.match(summary, /Over 18/);
  });
});
