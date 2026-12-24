import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api.js';

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function ChatPanel({
  matchId,
  messages,
  isAuthenticated,
  userId,
  onMessageSent,
  onSignIn,
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listEndRef = useRef(null);

  useEffect(() => {
    const list = listEndRef.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError('');
    try {
      const data = await apiFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        body: { text: trimmed },
      });
      setText('');
      if (data.message) {
        onMessageSent?.(data.message);
      }
    } catch (err) {
      setError(err.message || 'Could not send message');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card chat-card">
      <div className="card-header">
        <h2>Fan Chat</h2>
        <span className="muted">Max 5 / 10s</span>
      </div>

      <div className="chat-messages" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <p className="muted">No messages yet. Say hi to the stand!</p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={msg.userId === userId ? 'chat-msg own' : 'chat-msg'}
            >
              <div className="chat-meta">
                <strong>{msg.userName}</strong>
                {msg.userRole === 'admin' && <span className="pill pill-admin">ADMIN</span>}
                <span className="chat-time">{formatTime(msg.createdAt)}</span>
              </div>
              <p className="chat-body">{msg.body}</p>
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      {isAuthenticated ? (
        <form className="chat-form" onSubmit={handleSend}>
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          <div className="chat-input-row">
            <input
              type="text"
              aria-label="Chat message"
              maxLength={500}
              placeholder="React to the match…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={sending || !text.trim()}
            >
              Send
            </button>
          </div>
        </form>
      ) : (
        <div className="gate-box">
          <p>Sign in to chat with other fans watching live.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      )}
    </section>
  );
}