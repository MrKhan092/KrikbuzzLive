import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildFallbackCommentary } from './commentaryService.js';

describe('buildFallbackCommentary', () => {
  const board = { runs: 42, wickets: 2 };

  it('produces accurate fallback commentary for wickets, extras, boundaries, and dots', () => {
    const wicket = buildFallbackCommentary({
      batsman: 'Rohit',
      bowler: 'Starc',
      isWicket: true,
      wicketType: 'bowled',
      dismissedBatter: 'Rohit',
    }, board);
    assert.match(wicket, /WICKET/i);
    assert.match(wicket, /Rohit/);
    assert.match(wicket, /42\/2/);

    const wide = buildFallbackCommentary({
      batsman: 'Rohit',
      bowler: 'Starc',
      extraType: 'wide',
      totalRuns: 1,
    }, board);
    assert.match(wide, /Wide/i);

    const noBall = buildFallbackCommentary({
      batsman: 'Rohit',
      bowler: 'Starc',
      extraType: 'no_ball',
      runsOffBat: 4,
      extras: 1,
    }, board);
    assert.match(noBall, /No-ball/i);
    assert.match(noBall, /4 off the bat/);

    const six = buildFallbackCommentary({
      batsman: 'Kohli',
      bowler: 'Rabada',
      totalRuns: 6,
    }, board);
    assert.match(six, /SIX/);

    const dot = buildFallbackCommentary({
      batsman: 'Kohli',
      bowler: 'Rabada',
      totalRuns: 0,
    }, board);
    assert.match(dot, /Dot ball/i);
  });
});
