function badgeForBall(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'ball-pill wicket' };
  if (ball.extraType === 'wide') {
    return { label: ball.totalRuns > 1 ? `${ball.totalRuns}wd` : 'WD', cls: 'ball-pill extra' };
  }
  if (ball.extraType === 'no_ball') {
    return { label: ball.runsOffBat > 0 ? `${ball.runsOffBat}+NB` : 'NB', cls: 'ball-pill extra' };
  }
  if (ball.totalRuns === 4) return { label: '4', cls: 'ball-pill four' };
  if (ball.totalRuns === 6) return { label: '6', cls: 'ball-pill six' };
  if (ball.totalRuns === 0) return { label: '•', cls: 'ball-pill dot' };
  return { label: String(ball.totalRuns), cls: 'ball-pill' };
}

function defaultDescription(ball) {
  if (ball.isWicket) {
    return `WICKET! ${ball.dismissedBatter || ball.batsman} (${ball.wicketType || 'out'}) off ${ball.bowler}.`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball bowled by ${ball.bowler} (+${ball.totalRuns}).`;
  }
  if (ball.extraType === 'no_ball') {
    return `No-ball by ${ball.bowler}! ${ball.runsOffBat} off the bat (+${ball.extras} extra).`;
  }
  if (ball.totalRuns === 0) return `Dot ball. ${ball.bowler} keeps ${ball.batsman} quiet.`;
  if (ball.totalRuns === 4) return `FOUR! ${ball.batsman} drills ${ball.bowler} to the boundary.`;
  if (ball.totalRuns === 6) return `SIX! ${ball.batsman} sends ${ball.bowler} over the ropes.`;
  return `${ball.batsman} takes ${ball.totalRuns} run${ball.totalRuns > 1 ? 's' : ''} off ${ball.bowler}.`;
}

// Newest first, split into overs
function groupByOver(balls) {
  const groups = [];
  for (const ball of [...balls].sort((a, b) => b.seq - a.seq)) {
    const key = `${ball.loopNumber}-${ball.overNumber}`;
    if (groups.at(-1)?.key !== key) groups.push({ key, over: ball.overNumber, balls: [] });
    groups.at(-1).balls.push(ball);
  }
  return groups;
}

export default function BallFeed({ balls }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Ball by ball</h2>
      </div>

      {balls.length === 0 ? (
        <p className="muted">No balls yet. The next one is on its way.</p>
      ) : (
        <div className="ball-feed" tabIndex={0} role="region" aria-label="Commentary">
          {groupByOver(balls).map((group) => (
            <div key={group.key}>
              <h3 className="over-head">Over {group.over}</h3>
              <ul>
                {group.balls.map((ball) => {
                  const badge = badgeForBall(ball);
                  return (
                    <li key={ball.seq} className={`feed-item ${badge.cls.replace('ball-pill', '').trim()}`}>
                      <div className="feed-left">
                        <span className={badge.cls.replace('ball-pill', 'chip')}>{badge.label}</span>
                        <span className="feed-over">{ball.overNumber - 1}.{ball.ballInOver}</span>
                      </div>
                      <div>
                        <p className="feed-text">{ball.commentary || defaultDescription(ball)}</p>
                        <p className="feed-meta">
                          {ball.bowler} to {ball.batsman}
                          {ball.commentaryStatus === 'generated' && <span className="ai-tag">AI</span>}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}