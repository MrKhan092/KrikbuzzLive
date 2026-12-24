// Who is at the crease, who is bowling, and runs scored in each over
export default function MatchInsights({ scoreboard }) {
  const last = scoreboard?.lastBall;
  const batting = scoreboard?.batting ?? [];
  const atCrease = last
    ? [last.batsman, last.nonStriker].filter((name) => name && !(last.isWicket && name === last.dismissedBatter))
    : [];
  const bowler = scoreboard?.bowling?.find((b) => b.name === last?.bowler);
  const overs = scoreboard?.overSummaries ?? [];
  const highest = Math.max(12, ...overs.map((o) => o.runs));

  return (
    <>
      <section className="card">
        <div className="card-header"><h2>At the crease</h2></div>
        {atCrease.length === 0 ? (
          <p className="muted">Waiting for the first ball.</p>
        ) : (
          <ul className="players">
            {atCrease.map((name) => {
              const stats = batting.find((b) => b.name === name);
              return (
                <li key={name}>
                  <span>{name}<small>4s: {stats?.fours ?? 0}, 6s: {stats?.sixes ?? 0}</small></span>
                  <strong>{stats?.runs ?? 0}<small>({stats?.balls ?? 0})</small></strong>
                </li>
              );
            })}
          </ul>
        )}
        {bowler && (
          <ul className="players bowler">
            <li>
              <span>{bowler.name}<small>{bowler.overs} overs, economy {bowler.economy.toFixed(1)}</small></span>
              <strong>{bowler.wickets}/{bowler.runsConceded}</strong>
            </li>
          </ul>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Runs per over</h2>
          <span className="muted">red means a wicket</span>
        </div>
        <ol className="chart">
          {Array.from({ length: 20 }, (_, i) => {
            const over = overs.find((o) => o.overNumber === i + 1);
            const label = over ? `Over ${i + 1}: ${over.runs} runs, ${over.wickets} wickets` : `Over ${i + 1}: not bowled`;
            return (
              <li key={i} title={label} aria-label={label}>
                <span
                  className={over?.wickets ? 'bar lost' : 'bar'}
                  style={{ height: over ? `${Math.max(6, (over.runs / highest) * 100)}%` : '0%' }}
                />
              </li>
            );
          })}
        </ol>
        <p className="chart-axis"><span>1</span><span>10</span><span>20</span></p>
      </section>
    </>
  );
}