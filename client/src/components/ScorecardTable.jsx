export default function ScorecardTable({ scoreboard }) {
  const batting = scoreboard?.batting ?? [];
  const bowling = scoreboard?.bowling ?? [];

  return (
    <section className="card">
      <div className="card-header"><h2>Scorecard</h2></div>
      {batting.length === 0 ? (
        <p className="muted">The scorecard fills in once the first ball is bowled.</p>
      ) : (
        <>
          <table className="score-table">
            <thead>
              <tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr>
            </thead>
            <tbody>
              {batting.map((b) => (
                <tr key={b.name}>
                  <th scope="row">{b.name}<small>{b.out ? 'out' : 'not out'}</small></th>
                  <td><strong>{b.runs}</strong></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{Math.round(b.strikeRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="score-table">
            <thead>
              <tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Econ</th></tr>
            </thead>
            <tbody>
              {bowling.map((b) => (
                <tr key={b.name}>
                  <th scope="row">{b.name}</th>
                  <td>{b.overs}</td><td>{b.runsConceded}</td><td><strong>{b.wickets}</strong></td><td>{b.economy.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}