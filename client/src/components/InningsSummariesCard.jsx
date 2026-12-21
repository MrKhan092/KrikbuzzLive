export default function InningsSummariesCard({ summaries }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Innings Summaries</h2>
        <span className="muted">{summaries.length} completed</span>
      </div>

      {summaries.length === 0 ? (
        <p className="muted">
          Completed innings summaries appear automatically when a loop finishes (20 overs or 10 wickets).
        </p>
      ) : (
        <ul className="qa-list">
          {summaries.map((item) => (
            <li key={item.loopNumber} className="qa-item">
              <div className="qa-question">
                <span>
                  Loop #{item.loopNumber} · {item.stats?.runs ?? 0}/{item.stats?.wickets ?? 0} (
                  {item.stats?.overs ?? '0.0'} ov)
                </span>
                <span className={item.status === 'generated' ? 'pill pill-live' : 'pill pill-fan'}>
                  {item.status === 'generated' ? 'Gemini' : item.status === 'pending' ? 'Pending' : 'Stats'}
                </span>
              </div>
              <p className="qa-answer">
                {item.summary || 'Generating innings recap…'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
