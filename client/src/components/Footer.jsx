export default function Footer({ onOpenTab, matchTitle }) {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <p className="brand-name">Krik<em>buzz</em></p>
          <p className="muted">A live match centre: every ball as it happens, with predictions, fan chat and AI answers.</p>
        </div>
        <nav aria-label="Footer">
          <h2>Explore</h2>
          {[['live', 'Live match'], ['predict', 'Predictions'], ['chat', 'Fan chat'], ['scorecard', 'Scorecard']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => onOpenTab(id)}>{label}</button>
          ))}
        </nav>
        <div>
          <h2>Now playing</h2>
          <p className="muted">{matchTitle}</p>
          <p className="muted">A new innings starts as soon as one ends.</p>
        </div>
      </div>
      <p className="footer-note">This match is simulated for demonstration. It is not a real fixture, and Krikbuzz has no link to any real player or team.</p>
    </footer>
  );
}