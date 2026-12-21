import { useState } from 'react';
import { useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import AuthPanel from './components/AuthPanel.jsx';

function FanGate({ message, onSignIn }) {
  return (
    <div className="gate-box">
      <p>{message}</p>
      <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>
        Sign in
      </button>
    </div>
  );
}

export default function App() {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  const [activeView, setActiveView] = useState('match');

  if (loading) {
    return (
      <div className="app-shell">
        <div className="loading-state">Loading Krikbuzz…</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Navbar activeView={activeView} onChangeView={setActiveView} />

      <main className="container">
        {activeView === 'auth' ? (
          <div className="auth-wrapper">
            <AuthPanel onSuccess={() => setActiveView('match')} />
          </div>
        ) : (
          <div className="match-grid">
            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <h2>Mumbai Meteors vs Delhi Dynamos</h2>
                  <span className="pill pill-live">Match ID: demo</span>
                </div>
                <div className="scoreboard-hero">
                  <div className="score-figure">0/0</div>
                  <div className="muted">Overs: 0.0 · Loop #1</div>
                </div>
                <p className="muted">
                  Live ball-by-ball scoreboard and WebSocket feed connect here in Phases 2–3.
                  Watching is public — no login required.
                </p>
                {isAdmin && (
                  <div className="gate-box">
                    <p>Admin controls (Simulate Ball) will appear here in Step 6.</p>
                    <span className="pill pill-admin">ADMIN READY</span>
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>Ball-by-Ball Commentary</h2>
                </div>
                <p className="muted">
                  Saved deliveries and async Gemini commentary will stream in order here.
                </p>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>Ask the Match (AI)</h2>
                </div>
                {isAuthenticated ? (
                  <p className="muted">
                    Grounded Q&amp;A (&ldquo;Who is the top scorer?&rdquo;) arrives in Phase 6.
                  </p>
                ) : (
                  <FanGate
                    message="Sign in to ask live match questions."
                    onSignIn={() => setActiveView('auth')}
                  />
                )}
              </section>
            </div>

            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <h2>Over Predictions &amp; Leaderboard</h2>
                </div>
                {isAuthenticated ? (
                  <p className="muted">
                    Guess runs per over (0-5, 6-10, 11+) and climb the leaderboard in Phase 4.
                  </p>
                ) : (
                  <FanGate
                    message="Sign in to lock in over predictions and earn points."
                    onSignIn={() => setActiveView('auth')}
                  />
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>Fan Chat</h2>
                </div>
                {isAuthenticated ? (
                  <p className="muted">
                    Rate-limited, moderated live fan chat arrives in Phase 5.
                  </p>
                ) : (
                  <FanGate
                    message="Sign in to chat with other fans watching live."
                    onSignIn={() => setActiveView('auth')}
                  />
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
