import { useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import InningsSummariesCard from './InningsSummariesCard.jsx';

export default function Highlights({ matchId, refreshSignal, summaries }) {
  const [leaders, setLeaders] = useState([]);

  useEffect(() => {
    let active = true;
    apiFetch(`/api/matches/${matchId}/leaderboard`, { token: null })
      .then((data) => active && setLeaders((data.leaderboard || []).slice(0, 5)))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [matchId, refreshSignal]);

  return (
    <div className="highlights">
      <section className="card">
        <div className="card-header"><h2>Top predictors</h2></div>
        {leaders.length === 0 ? (
          <p className="muted">Nobody has scored yet. Lock in a pick to take the top spot.</p>
        ) : (
          <ol>
            {leaders.map((entry) => (
              <li key={entry.userId} className="compact-item">
                <span><span className="rank-num">{entry.rank}</span>{entry.name}</span>
                <strong>{entry.points} pts</strong>
              </li>
            ))}
          </ol>
        )}
      </section>

      <InningsSummariesCard summaries={summaries.slice(0, 2)} />

      <section className="card">
        <div className="card-header"><h2>How predictions work</h2></div>
        <ol className="steps">
          <li><span>1</span>Pick 0-5, 6-10 or 11+ runs for the next over.</li>
          <li><span>2</span>Your pick locks when that over starts.</li>
          <li><span>3</span>Score 10 points if you are right, or 3 if you are one range away.</li>
        </ol>
      </section>
    </div>
  );
}