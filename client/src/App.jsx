import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from './api.js';
import { useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import AuthPanel from './components/AuthPanel.jsx';
import ScoreboardCard from './components/ScoreboardCard.jsx';
import BallFeed from './components/BallFeed.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import AskPanel from './components/AskPanel.jsx';
import InningsSummariesCard from './components/InningsSummariesCard.jsx';

const MATCH_ID = 'demo';
const WS_BASE = (import.meta.env.VITE_WS_URL || 'ws://localhost:4000').replace(/\/$/, '');
const MAX_BACKOFF_MS = 10_000;

export default function App() {
  const { user, loading, isAuthenticated, isAdmin } = useAuth();
  const [activeView, setActiveView] = useState('match');
  const [match, setMatch] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [predictionRefresh, setPredictionRefresh] = useState(0);
  const [matchReady, setMatchReady] = useState(false);
  const [wsStatus, setWsStatus] = useState('connecting');
  const [feedError, setFeedError] = useState('');
  const [simulating, setSimulating] = useState(false);

  const lastSeqRef = useRef(0);

  const advanceLastSeq = useCallback((seq) => {
    if (seq > lastSeqRef.current) {
      lastSeqRef.current = seq;
      setLastSeq(seq);
    }
  }, []);

  const mergeBalls = useCallback((incoming) => {
    if (!incoming || incoming.length === 0) return;
    setBalls((prev) => {
      const seen = new Set(prev.map((b) => b.seq));
      let changed = false;
      const next = [...prev];
      for (const ball of incoming) {
        if (!seen.has(ball.seq)) {
          seen.add(ball.seq);
          next.push(ball);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const mergeChatMessage = useCallback((incoming) => {
    if (!incoming) return;
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === incoming.id)) return prev;
      return [...prev, incoming].slice(-100);
    });
  }, []);

  const upsertSummary = useCallback((incoming) => {
    if (!incoming) return;
    setSummaries((prev) => {
      const filtered = prev.filter((s) => s.loopNumber !== incoming.loopNumber);
      return [incoming, ...filtered].sort((a, b) => b.loopNumber - a.loopNumber);
    });
  }, []);

  const loadInitialMatch = useCallback(async () => {
    try {
      setFeedError('');
      const [summary, feed, chat, summaryList] = await Promise.all([
        apiFetch(`/api/matches/${MATCH_ID}`),
        apiFetch(`/api/matches/${MATCH_ID}/balls?since=0`),
        apiFetch(`/api/matches/${MATCH_ID}/chat?limit=50`),
        apiFetch(`/api/matches/${MATCH_ID}/summaries`),
      ]);
      setMatch(summary.match);
      setScoreboard(summary.scoreboard);
      setBalls(feed.balls);
      setChatMessages(chat.messages || []);
      setSummaries(summaryList.summaries || []);
      advanceLastSeq(Math.max(summary.lastSeq || 0, feed.lastSeq || 0));
    } catch (err) {
      setFeedError(err.message || 'Could not load match state');
    } finally {
      setMatchReady(true);
    }
  }, [advanceLastSeq]);

  useEffect(() => {
    loadInitialMatch();
  }, [loadInitialMatch]);

  useEffect(() => {
    if (!matchReady) return undefined;

    let cancelled = false;
    let attempt = 0;
    let ws = null;
    let reconnectTimer = null;

    function connect() {
      if (cancelled) return;
      setWsStatus('connecting');
      const since = lastSeqRef.current;
      const url = `${WS_BASE}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setWsStatus('open');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ball' && msg.ball) {
            if (msg.match) setMatch(msg.match);
            if (msg.scoreboard) setScoreboard(msg.scoreboard);
            mergeBalls([msg.ball]);
            advanceLastSeq(msg.ball.seq);
            setPredictionRefresh((n) => n + 1);
          } else if (msg.type === 'predictions_scored') {
            setPredictionRefresh((n) => n + 1);
          } else if (msg.type === 'commentary' && msg.seq) {
            setBalls((prev) => prev.map((ball) => (
              ball.seq === msg.seq
                ? {
                  ...ball,
                  commentary: msg.commentary,
                  commentaryStatus: msg.commentaryStatus,
                }
                : ball
            )));
          } else if (msg.type === 'innings_summary' && msg.summary) {
            upsertSummary(msg.summary);
          } else if (msg.type === 'chat' && msg.message) {
            mergeChatMessage(msg.message);
          } else if (msg.type === 'sync_complete') {
            if (msg.match) setMatch(msg.match);
            if (msg.scoreboard) setScoreboard(msg.scoreboard);
            if (msg.lastSeq) advanceLastSeq(msg.lastSeq);
            setPredictionRefresh((n) => n + 1);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsStatus('closed');
        const delay = Math.min(MAX_BACKOFF_MS, 500 * (2 ** attempt)) + Math.floor(Math.random() * 250);
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchReady, mergeBalls, mergeChatMessage, upsertSummary, advanceLastSeq]);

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
      mergeBalls(data.balls);
      if (data.ball?.seq) {
        advanceLastSeq(data.ball.seq);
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
      <Navbar activeView={activeView} onChangeView={setActiveView} wsStatus={wsStatus} />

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

              <AskPanel
                matchId={MATCH_ID}
                isAuthenticated={isAuthenticated}
                onSignIn={() => setActiveView('auth')}
              />

              <InningsSummariesCard summaries={summaries} />
            </div>

            <div className="stack">
              <PredictionsPanel
                matchId={MATCH_ID}
                isAuthenticated={isAuthenticated}
                userId={user?.id}
                refreshSignal={predictionRefresh}
                onSignIn={() => setActiveView('auth')}
              />

              <ChatPanel
                matchId={MATCH_ID}
                messages={chatMessages}
                isAuthenticated={isAuthenticated}
                userId={user?.id}
                onMessageSent={mergeChatMessage}
                onSignIn={() => setActiveView('auth')}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
