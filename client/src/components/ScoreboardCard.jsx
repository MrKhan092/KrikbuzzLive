function getBadgeClass(badge) {
  if (badge === 'W') return 'ball-pill wicket';
  if (badge === '4') return 'ball-pill four';
  if (badge === '6') return 'ball-pill six';
  if (badge.includes('WD') || badge.includes('NB')) return 'ball-pill extra';
  if (badge === '•') return 'ball-pill dot';
  return 'ball-pill';
}

export default function ScoreboardCard({
  match,
  scoreboard,
  lastSeq,
  isAdmin,
  simulating,
  onSimulate,
}) {
  const title = match
    ? `${match.battingTeam} vs ${match.bowlingTeam}`
    : 'Mumbai Meteors vs Delhi Dynamos';
  const runs = scoreboard?.runs ?? 0;
  const wickets = scoreboard?.wickets ?? 0;
  const overs = scoreboard?.overs ?? '0.0';
  const totalOvers = match?.totalOvers ?? 20;
  const loopNumber = match?.loopNumber ?? 1;
  const runRate = scoreboard?.runRate ?? 0;
  const extrasTotal = scoreboard?.extras?.total ?? 0;
  const badges = scoreboard?.currentOver?.badges ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <h2>{title}</h2>
        <span className="pill pill-live">Match ID: {match?.id ?? 'demo'}</span>
      </div>

      <div className="scoreboard-hero">
        <div className="score-figure" aria-live="polite" aria-atomic="true">
          {runs}/{wickets}
        </div>
        <div className="score-meta">
          <span>Overs: {overs} / {totalOvers}</span>
          <span>CRR: {runRate.toFixed(2)}</span>
          <span>Loop #{loopNumber}</span>
          <span>Seq #{lastSeq}</span>
        </div>
      </div>

      <div className="stat-strip">
        <div>
          <span className="stat-label">Extras</span>
          <span className="stat-value">
            {extrasTotal} (wd {scoreboard?.extras?.wides ?? 0}, nb {scoreboard?.extras?.noBalls ?? 0})
          </span>
        </div>
        <div>
          <span className="stat-label">Top Scorer</span>
          <span className="stat-value">
            {scoreboard?.topScorer
              ? `${scoreboard.topScorer.name} ${scoreboard.topScorer.runs} (${scoreboard.topScorer.balls})`
              : '—'}
          </span>
        </div>
        <div>
          <span className="stat-label">Best Bowler</span>
          <span className="stat-value">
            {scoreboard?.bestBowler
              ? `${scoreboard.bestBowler.name} ${scoreboard.bestBowler.wickets}/${scoreboard.bestBowler.runsConceded}`
              : '—'}
          </span>
        </div>
      </div>

      <div className="this-over">
        <span className="stat-label">This over</span>
        <div className="ball-pills">
          {badges.length > 0 ? (
            badges.map((badge, idx) => (
              <span key={`${badge}-${idx}`} className={getBadgeClass(badge)}>
                {badge}
              </span>
            ))
          ) : (
            <span className="muted">Waiting for the first ball…</span>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="admin-bar">
          <span className="pill pill-admin">ADMIN</span>
          <div className="admin-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={simulating}
              onClick={() => onSimulate(1)}
            >
              {simulating ? 'Bowling…' : 'Simulate Ball'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={simulating}
              onClick={() => onSimulate(6)}
            >
              Simulate 6 Balls
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
