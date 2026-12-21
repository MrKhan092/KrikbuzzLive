import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './api.js';
import { useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import AuthPanel from './components/AuthPanel.jsx';
import ScoreboardCard from './components/ScoreboardCard.jsx';
import BallFeed from './components/BallFeed.jsx';

const MATCH_ID = 'demo';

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
  const [match, setMatch] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [feedError, setFeedError] = useState('');
  const [simulating, setSimulating] = useState(false);

  const loadInitialMatch = useCallback(async () => {
    try {
      setFeedError('');
      const [summary, feed] = await Promise.all([
        apiFetch(`/api/matches/${MATCH_ID}`),
        apiFetch(`/api/matches/${MATCH_ID}/balls?since=0`),
      ]);
      setMatch(summary.match);
      setScoreboard(summary.scoreboard);
      setBalls(feed.balls);
      setLastSeq(Math.max(summary.lastSeq || 0, feed.lastSeq || 0));
    } catch (err) {
      setFeedError(err.message || 'Could not load match state');
    }
  }, []);

  useEffect(() => {
    loadInitialMatch();
  }, [loadInitialMatch]);

  async function handleSimulate(count) {
    setSimulating(true);
    setFeedError('');
    try {
      const data = await apiFetch(`/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        body: { count },
      });
      setMatch(data.match);
      setScoreboard(data.scoreboard);
      setBalls((prev) => {
        const seen = new Set(prev.map((b) => b.seq));
        const merged = [...prev];
        for (const ball of data.balls) {
          if (!seen.has(ball.seq)) {
            merged.push(ball);
          }
        }
        return merged;
      });
      if (data.ball?.seq) {
        setLastSeq((prev) => Math.max(prev, data.ball.seq));
      }
    } catch (err) {
      setFeedError(err.message || 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  }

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
              {feedError && (
                <p className="alert error" role="alert">
                  {feedError}
                </p>
              )}

              <ScoreboardCard
                match={match}
                scoreboard={scoreboard}
                lastSeq={lastSeq}
                isAdmin={isAdmin}
                simulating={simulating}
                onSimulate={handleSimulate}
              />

              <BallFeed balls={balls} />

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
