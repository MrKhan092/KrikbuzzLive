function chipClass(badge) {
  if (badge === 'W') return 'chip wicket';
  if (badge === '4') return 'chip four';
  if (badge === '6') return 'chip six';
  if (badge.includes('WD') || badge.includes('NB')) return 'chip extra';
  if (badge === '•') return 'chip dot';
  return 'chip';
}

export default function ScoreboardCard({
  match,
  scoreboard,
  lastSeq,
  isAdmin,
  simulating,
  onSimulate,
}) {
  const over = scoreboard?.currentOver;
  const badges = over?.badges ?? [];
  const emptySlots = Math.max(0, 6 - (over?.legalBalls ?? 0));
  const top = scoreboard?.topScorer;
  const best = scoreboard?.bestBowler;

  return (
    <section className="board" aria-label="Scoreboard">
      <div className="board-teams">
        <h1>{match?.battingTeam ?? 'Mumbai Meteors'}</h1>
        <p>batting against {match?.bowlingTeam ?? 'Delhi Dynamos'}</p>
      </div>

      <div className="board-score">
        <div className="score-figure" aria-live="polite" aria-atomic="true">
          {scoreboard?.runs ?? 0}<span>/{scoreboard?.wickets ?? 0}</span>
        </div>
        <dl className="board-rates">
          <div><dt>Overs</dt><dd>{scoreboard?.overs ?? '0.0'}<small> of {match?.totalOvers ?? 20}</small></dd></div>
          <div><dt>Run rate</dt><dd>{(scoreboard?.runRate ?? 0).toFixed(2)}</dd></div>
        </dl>
      </div>

      <div className="over-strip">
        <p>
          Over {over?.overNumber ?? 1}
          <strong>{over?.runs ?? 0} {over?.runs === 1 ? 'run' : 'runs'}</strong>
        </p>
        <ol aria-label="Balls in this over">
          {badges.map((badge, i) => (
            <li key={`${i}-${badge}`} className={chipClass(badge)}>{badge}</li>
          ))}
          {Array.from({ length: emptySlots }, (_, i) => (
            <li key={`empty-${i}`} className="chip empty" aria-label="Not bowled" />
          ))}
        </ol>
      </div>

      <dl className="board-leaders">
        <div>
          <dt>Top scorer</dt>
          <dd>{top ? `${top.name} ${top.runs} (${top.balls})` : 'No runs yet'}</dd>
        </div>
        <div>
          <dt>Best bowler</dt>
          <dd>{best ? `${best.name} ${best.wickets}/${best.runsConceded}` : 'Yet to bowl'}</dd>
        </div>
        <div>
          <dt>Extras</dt>
          <dd>{scoreboard?.extras?.total ?? 0}</dd>
        </div>
      </dl>

      <p className="board-meta">Innings {match?.loopNumber ?? 1}, ball feed at #{lastSeq}</p>

      {isAdmin && (
        <div className="admin-bar">
          <span>Admin controls</span>
          <button type="button" className="btn btn-light btn-sm" disabled={simulating} onClick={() => onSimulate(1)}>
            {simulating ? 'Bowling…' : 'Bowl 1 ball'}
          </button>
          <button type="button" className="btn btn-light btn-sm" disabled={simulating} onClick={() => onSimulate(6)}>
            Bowl 6 balls
          </button>
        </div>
      )}
    </section>
  );
}