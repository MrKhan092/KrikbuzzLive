function chipClass(badge) {
  if (badge === 'W') return 'chip wicket';
  if (badge === '4') return 'chip four';
  if (badge === '6') return 'chip six';
  if (badge.includes('WD') || badge.includes('NB')) return 'chip extra';
  if (badge === '•') return 'chip dot';
  return 'chip';
}

// Original monogram crests, one per side
function Crest({ name, tone }) {
  const letters = name.split(' ').map((word) => word[0]).join('').slice(0, 2);
  return <span className={`crest ${tone}`} aria-hidden="true">{letters}</span>;
}

export default function ScoreboardCard({ match, scoreboard, isAdmin, simulating, onSimulate }) {
  const batting = match?.battingTeam ?? 'Mumbai Meteors';
  const bowling = match?.bowlingTeam ?? 'Delhi Dynamos';
  const over = scoreboard?.currentOver;
  const badges = over?.badges ?? [];
  const emptySlots = Math.max(0, 6 - (over?.legalBalls ?? 0));
  const last = scoreboard?.lastBall;
  const moment = last?.isWicket ? 'Wicket' : last?.runsOffBat === 6 ? 'Six' : last?.runsOffBat === 4 ? 'Four' : null;

  return (
    <section className="hero" aria-label="Scoreboard">
      <div className="hero-score">
        <div className="hero-teams">
          <Crest name={batting} tone="home" />
          <div>
            <h1>{batting}</h1>
            <p>vs {bowling}</p>
          </div>
          <Crest name={bowling} tone="away" />
        </div>
        <div className="score-line">
          <div className="score-figure" aria-live="polite" aria-atomic="true">
            {scoreboard?.runs ?? 0}<span>/{scoreboard?.wickets ?? 0}</span>
          </div>
          <p>{scoreboard?.overs ?? '0.0'} <small>of {match?.totalOvers ?? 20} overs</small></p>
        </div>
      </div>

      <div className="hero-over">
        <div className="hero-over-head">
          <h2>Over {over?.overNumber ?? 1}</h2>
          {moment && <span key={last.seq} className={`moment ${moment.toLowerCase()}`}>{moment}</span>}
          <strong>{over?.runs ?? 0} {over?.runs === 1 ? 'run' : 'runs'}</strong>
        </div>
        <ol aria-label="Balls in this over">
          {badges.map((badge, i) => (
            <li key={`${i}-${badge}`} className={chipClass(badge)}>{badge}</li>
          ))}
          {Array.from({ length: emptySlots }, (_, i) => (
            <li key={`empty-${i}`} className="chip empty" aria-label="Not bowled" />
          ))}
        </ol>
      </div>

      <dl className="hero-stats">
        <div><dt>Run rate</dt><dd>{(scoreboard?.runRate ?? 0).toFixed(2)}</dd></div>
        <div><dt>Fours</dt><dd>{scoreboard?.boundaries?.fours ?? 0}</dd></div>
        <div><dt>Sixes</dt><dd>{scoreboard?.boundaries?.sixes ?? 0}</dd></div>
        <div><dt>Extras</dt><dd>{scoreboard?.extras?.total ?? 0}</dd></div>
      </dl>

      {isAdmin && (
        <div className="admin-bar">
          <span>Admin controls</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={simulating} onClick={() => onSimulate(1)}>
            {simulating ? 'Bowling…' : 'Bowl 1 ball'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={simulating} onClick={() => onSimulate(6)}>
            Bowl 6 balls
          </button>
        </div>
      )}
    </section>
  );
}