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

export default function BallFeed({ balls }) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <section className="card">
      <div className="card-header">
        <h2>Ball-by-Ball Commentary</h2>
        <span className="muted">{ordered.length} balls</span>
      </div>

      {ordered.length === 0 ? (
        <p className="muted">
          No balls bowled yet. Log in as admin and click Simulate Ball to start the match!
        </p>
      ) : (
        <ul className="ball-feed">
          {ordered.map((ball) => {
            const badge = badgeForBall(ball);
            return (
              <li key={ball.seq} className="feed-item">
                <div className="feed-left">
                  <span className={badge.cls}>{badge.label}</span>
                  <span className="feed-over">
                    {ball.overNumber - 1}.{ball.ballInOver}
                  </span>
                </div>
                <div className="feed-body">
                  <div className="feed-meta">
                    <strong>{ball.bowler}</strong> to <strong>{ball.batsman}</strong>
                    <span className="seq-tag">
                      {ball.commentaryStatus === 'generated' && (
                        <span className="ai-tag">AI</span>
                      )}
                      #{ball.seq} · Loop {ball.loopNumber}
                    </span>
                  </div>
                  <p className="feed-text">
                    {ball.commentary || defaultDescription(ball)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
