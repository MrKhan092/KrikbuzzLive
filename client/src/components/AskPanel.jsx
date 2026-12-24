import { useState } from 'react';
import { apiFetch } from '../api.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What is the run rate?',
  'How many extras?',
];

const SpeechRecognition = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : null;

export default function AskPanel({ matchId, isAuthenticated, onSignIn }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);

  function askByVoice() {
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.onresult = (event) => {
      const spoken = event.results[0][0].transcript;
      setQuestion(spoken);
      askQuestion(spoken);
    };
    recognition.onerror = () => setError('Could not hear you. Check microphone access.');
    recognition.onend = () => setListening(false);
    setError('');
    setListening(true);
    recognition.start();
  }

  async function askQuestion(rawText) {
    const q = rawText.trim();
    if (q.length < 2) return;

    setAsking(true);
    setError('');
    try {
      const data = await apiFetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: q },
      });
      setHistory((prev) => [data, ...prev].slice(0, 6));
      setQuestion('');
    } catch (err) {
      setError(err.message || 'Could not answer your question');
    } finally {
      setAsking(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    askQuestion(question);
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>Ask the Match (AI)</h2>
        <span className="muted">Grounded in DB stats</span>
      </div>

      {!isAuthenticated ? (
        <div className="gate-box">
          <p>Sign in to ask live match questions.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      ) : (
        <div className="ask-section">
          <div className="suggestion-chips">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className="chip-btn"
                disabled={asking}
                onClick={() => askQuestion(s)}
              >
                {s}
              </button>
            ))}
          </div>

          <form className="chat-form" onSubmit={handleSubmit}>
            {error && (
              <p className="alert error" role="alert">
                {error}
              </p>
            )}
            <div className="chat-input-row">
              <input
                type="text"
                aria-label="Your question about the match"
                maxLength={300}
                placeholder="Ask e.g. Who is the top scorer?"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              {SpeechRecognition && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={askByVoice}
                  disabled={asking || listening}
                  aria-label="Ask by voice"
                >
                  {listening ? 'Listening…' : '🎤'}
                </button>
              )}
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={asking || question.trim().length < 2}
              >
                {asking ? 'Asking…' : 'Ask'}
              </button>
            </div>
          </form>

          {history.length > 0 && (
            <ul className="qa-list">
              {history.map((item, idx) => (
                <li key={`${item.question}-${idx}`} className="qa-item">
                  <div className="qa-question">
                    <span>{item.question}</span>
                    <span className={item.known ? 'pill pill-live' : 'pill pill-warn'}>
                      {item.source === 'gemini'
                        ? 'Gemini'
                        : item.known
                          ? 'DB Stats'
                          : 'Unknown'}
                    </span>
                  </div>
                  <p className="qa-answer">{item.answer}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}