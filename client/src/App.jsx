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
import Highlights from './components/Highlights.jsx';
import Footer from './components/Footer.jsx';
import ScorecardTable from './components/ScorecardTable.jsx';
import MatchInsights from './components/MatchInsights.jsx';

// The side panel tabs; phones add a "Live" tab in a bottom bar
const TABS = [
  ['predict', 'Predict'],
  ['chat', 'Chat'],
  ['ask', 'Ask'],
  ['scorecard', 'Scorecard'],
];

const MATCH_ID = 'demo';
const WS_BASE = (import.meta.env.VITE_WS_URL
  || (import.meta.env.PROD ? window.location.origin.replace(/^http/, 'ws') : 'ws://localhost:4000')).replace(/\/$/, '');
const MAX_BALLS = 120;
const CACHE_KEY = 'krikbuzz_scorecard';

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY));
  } catch {
    return null;
  }
}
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
  const [notice, setNotice] = useState('');
  const [feedError, setFeedError] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [stale, setStale] = useState(false);
  const [tab, setTab] = useState('live');

  // On wide screens the commentary is always visible, so "live" means predictions
  const sideTab = tab === 'live' ? 'predict' : tab;

  const [authMode, setAuthMode] = useState('login');

  function openTab(id) {
    setActiveView('match');
    setTab(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openAuth(mode) {
    setAuthMode(mode);
    setActiveView('auth');
    window.scrollTo(0, 0);
  }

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
      return changed ? next.slice(-MAX_BALLS) : prev;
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
      const summary = await apiFetch(`/api/matches/${MATCH_ID}`);
      const recentSince = Math.max(0, (summary.lastSeq || 0) - 60);
      const [feed, chat, summaryList] = await Promise.all([
        apiFetch(`/api/matches/${MATCH_ID}/balls?since=${recentSince}`),
        apiFetch(`/api/matches/${MATCH_ID}/chat?limit=50`),
        apiFetch(`/api/matches/${MATCH_ID}/summaries`),
      ]);
      setMatch(summary.match);
      setScoreboard(summary.scoreboard);
      setBalls(feed.balls);
      setChatMessages(chat.messages || []);
      setSummaries(summaryList.summaries || []);
      advanceLastSeq(Math.max(summary.lastSeq || 0, feed.lastSeq || 0));
      setStale(false);
    } catch (err) {
      const saved = readCache();
      if (saved) {
        setMatch(saved.match);
        setScoreboard(saved.scoreboard);
        setBalls(saved.balls);
        setStale(true);
      } else {
        setFeedError(err.message || 'Could not load match state');
      }
    } finally {
      setMatchReady(true);
    }
  }, [advanceLastSeq]);

  useEffect(() => {
    loadInitialMatch();
  }, [loadInitialMatch]);

  // Offline: keep trying until the live match can be loaded again
  useEffect(() => {
    if (!stale) return undefined;
    const timer = setInterval(loadInitialMatch, 10_000);
    window.addEventListener('online', loadInitialMatch);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', loadInitialMatch);
    };
  }, [stale, loadInitialMatch]);

  useEffect(() => {
    if (stale || !match || !scoreboard) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ match, scoreboard, balls: balls.slice(-60) }));
    } catch {
      // storage may be full or blocked
    }
  }, [stale, match, scoreboard, balls]);

  useEffect(() => {
    if (!matchReady || stale) return undefined;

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
            // Picks only change at the start and end of an over
            if (msg.ball.ballInOver === 1 || msg.ball.ballInOver === 6 || msg.loopRolledOver) {
              setPredictionRefresh((n) => n + 1);
            }
            if (msg.loopRolledOver && msg.match?.loopNumber) {
              setNotice(`Innings ${msg.match.loopNumber} has started.`);
              setTimeout(() => setNotice(''), 6000);
            }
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
  }, [matchReady, stale, mergeBalls, mergeChatMessage, upsertSummary, advanceLastSeq]);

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
      <Navbar
        wsStatus={wsStatus}
        match={match}
        scoreboard={scoreboard}
        activeTab={activeView === 'match' ? tab : ''}
        onOpenTab={openTab}
        onAuth={openAuth}
      />

      <main className="container">
        {activeView === 'auth' ? (
          <div className="auth-wrapper">
            <AuthPanel key={authMode} initialMode={authMode} onSuccess={() => setActiveView('match')} />
          </div>
        ) : (
          <>
            {wsStatus === 'closed' && (
              <p className="alert warning" role="status">
                Connection dropped — reconnecting and replaying any missed balls…
              </p>
            )}

            {notice && (
              <p className="alert success" role="status">
                {notice}
              </p>
            )}

            {stale && (
              <p className="alert warning" role="status">
                You are offline. Showing the last saved scorecard.
              </p>
            )}

            {!matchReady && (
              <p className="alert success" role="status">Loading the match…</p>
            )}

            {feedError && (
              <div className="alert error alert-row" role="alert">
                <span>{feedError}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={loadInitialMatch}
                >
                  Retry
                </button>
              </div>
            )}

            <ScoreboardCard
              match={match}
              scoreboard={scoreboard}
              isAdmin={isAdmin}
              simulating={simulating}
              onSimulate={handleSimulate}
            />

            <div className={`match-grid show-${tab === 'live' ? 'live' : 'side'}`}>
              <div className="column insights">
                <MatchInsights scoreboard={scoreboard} />
              </div>

              <div className="column feed">
                <BallFeed balls={balls} />
              </div>

              <aside className="column side">
                <div className="sidetabs">
                  {TABS.map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={sideTab === id} onClick={() => setTab(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className={sideTab === 'predict' ? 'panel active' : 'panel'}>
                  <PredictionsPanel
                    matchId={MATCH_ID}
                    isAuthenticated={isAuthenticated}
                    userId={user?.id}
                    refreshSignal={predictionRefresh}
                    onSignIn={() => setActiveView('auth')}
                  />
                </div>
                <div className={sideTab === 'chat' ? 'panel active' : 'panel'}>
                  <ChatPanel
                    matchId={MATCH_ID}
                    messages={chatMessages}
                    isAuthenticated={isAuthenticated}
                    userId={user?.id}
                    onMessageSent={mergeChatMessage}
                    onSignIn={() => setActiveView('auth')}
                  />
                </div>
                <div className={sideTab === 'ask' ? 'panel active' : 'panel'}>
                  <AskPanel
                    matchId={MATCH_ID}
                    isAuthenticated={isAuthenticated}
                    onSignIn={() => setActiveView('auth')}
                  />
                </div>
                <div className={sideTab === 'scorecard' ? 'panel active' : 'panel'}>
                  <ScorecardTable scoreboard={scoreboard} />
                </div>
              </aside>
            </div>

            <Highlights matchId={MATCH_ID} refreshSignal={predictionRefresh} summaries={summaries} />

            <nav className="tabbar" aria-label="Match sections">
              {[['live', 'Live'], ...TABS].map(([id, label]) => (
                <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </nav>
          </>
        )}
      </main>

      <Footer onOpenTab={openTab} matchTitle={match ? `${match.battingTeam} vs ${match.bowlingTeam}` : 'Demo match'} />
    </div>
  );
}