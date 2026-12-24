import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';

const BUCKETS = [
  { value: '0-5', label: '0–5 runs' },
  { value: '6-10', label: '6–10 runs' },
  { value: '11+', label: '11+ runs' },
];

function statusBadge(pred) {
  if (pred.status === 'pending') return { label: 'Pending', cls: 'pill pill-warn' };
  if (pred.points === 10) return { label: `+10 (${pred.actualRuns})`, cls: 'pill pill-live' };
  if (pred.points === 3) return { label: `+3 (${pred.actualRuns})`, cls: 'pill pill-admin' };
  return { label: `0 (${pred.actualRuns})`, cls: 'pill pill-offline' };
}

export default function PredictionsPanel({
  matchId,
  isAuthenticated,
  userId,
  refreshSignal,
  onSignIn,
}) {
  const [leaderboard, setLeaderboard] = useState([]);
  const [predData, setPredData] = useState(null);
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeTab, setActiveTab] = useState('predict');

  const loadLeaderboard = useCallback(async () => {
    try {
      const data = await apiFetch(`/api/matches/${matchId}/leaderboard`, { token: null });
      setLeaderboard(data.leaderboard || []);
    } catch {
      // keep previous leaderboard on transient errors
    }
  }, [matchId]);

  const loadMyPredictions = useCallback(async () => {
    if (!isAuthenticated) {
      setPredData(null);
      return;
    }
    try {
      const data = await apiFetch(`/api/matches/${matchId}/predictions/me`);
      setPredData(data);
    } catch {
      // ignore transient errors
    }
  }, [matchId, isAuthenticated]);

  useEffect(() => {
    loadLeaderboard();
    loadMyPredictions();
  }, [loadLeaderboard, loadMyPredictions, refreshSignal]);

  const activeLoop = predData?.loopNumber ?? 1;
  const nextOpenOver = predData?.nextOpenOver ?? null;
  const myPredictions = predData?.predictions ?? [];
  const currentOverNum = nextOpenOver ?? 0;
  const alreadyPredictedCurrent = myPredictions.some(
    (p) => p.loopNumber === activeLoop && p.overNumber === currentOverNum,
  );

  // Clear the last confirmation once a new over opens
  useEffect(() => {
    setSuccess('');
    setError('');
  }, [currentOverNum]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!currentOverNum) return;
    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      await apiFetch(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        body: { innings: 1, over: currentOverNum, bucket: selectedBucket },
      });
      setSuccess(`Locked in ${selectedBucket} for Over ${currentOverNum} (innings ${activeLoop}).`);
      await loadMyPredictions();
    } catch (err) {
      setError(err.message || 'Could not save prediction');
      await loadMyPredictions();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>Predictions</h2>
        <span className="muted">10 points exact, 3 near</span>
      </div>

      <div className="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'predict'}
          className={activeTab === 'predict' ? 'tab active' : 'tab'}
          onClick={() => setActiveTab('predict')}
        >
          Predict
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'leaderboard'}
          className={activeTab === 'leaderboard' ? 'tab active' : 'tab'}
          onClick={() => setActiveTab('leaderboard')}
        >
          Leaderboard ({leaderboard.length})
        </button>
      </div>

      {activeTab === 'predict' ? (
        !isAuthenticated ? (
          <div className="gate-box">
            <p>Sign in to lock in over predictions and earn points.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>
              Sign in
            </button>
          </div>
        ) : (
          <div className="pred-section">
            <form onSubmit={handleSubmit} className="pred-form">
              <p className="muted" aria-live="polite">
                {currentOverNum
                  ? `How many runs will over ${currentOverNum} bring?`
                  : 'No over is open right now.'}
              </p>

              <div className="bucket-grid" role="group" aria-label="Run buckets">
                {BUCKETS.map((b) => (
                  <button
                    key={b.value}
                    type="button"
                    aria-pressed={selectedBucket === b.value}
                    className={selectedBucket === b.value ? 'bucket-btn active' : 'bucket-btn'}
                    onClick={() => setSelectedBucket(b.value)}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {error && (
                <p className="alert error" role="alert">
                  {error}
                </p>
              )}
              {success && (
                <p className="alert success" role="status">
                  {success}
                </p>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={submitting || !currentOverNum || alreadyPredictedCurrent}
              >
                {alreadyPredictedCurrent
                  ? `Already predicted Over ${currentOverNum}`
                  : submitting
                    ? 'Locking…'
                    : `Lock Over ${currentOverNum || '—'} (${selectedBucket})`}
              </button>
            </form>

            {myPredictions.length > 0 && (
              <div className="pred-history">
                <span className="stat-label">Your picks</span>
                <ul className="compact-list">
                  {myPredictions.slice(0, 6).map((pred) => {
                    const badge = statusBadge(pred);
                    return (
                      <li key={pred.id} className="compact-item">
                        <span>
                          Innings {pred.loopNumber}, over {pred.overNumber}: <strong>{pred.bucket}</strong>
                        </span>
                        <span className={badge.cls}>{badge.label}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )
      ) : leaderboard.length === 0 ? (
        <p className="muted">No scored predictions yet. Complete an over to see rankings!</p>
      ) : (
        <ol className="compact-list">
          {leaderboard.map((entry) => (
            <li
              key={entry.userId}
              className={entry.userId === userId ? 'compact-item highlight' : 'compact-item'}
            >
              <span className="leader-name">
                <span className="rank-num">#{entry.rank}</span>
                {entry.name}
                <span className="muted-inline">
                  {entry.exactHits} exact, {entry.nearMisses} near
                </span>
              </span>
              <strong>{entry.points} pts</strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}