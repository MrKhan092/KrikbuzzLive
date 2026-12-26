import { useAuth } from '../context/AuthContext.jsx';

const LINKS = [
  ['live', 'Live match'],
  ['predict', 'Predict'],
  ['chat', 'Fan chat'],
  ['ask', 'Ask AI'],
  ['scorecard', 'Scorecard'],
];

export default function Navbar({ wsStatus = 'connecting', match, scoreboard, activeTab, onOpenTab, onAuth }) {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const status = {
    open: ['LIVE', 'status open'],
    connecting: ['SYNCING', 'status connecting'],
  }[wsStatus] ?? ['OFFLINE', 'status closed'];
  const short = (name = '') => name.split(' ').map((word) => word[0]).join('');

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <button type="button" className="brand" onClick={() => onOpenTab('live')}>
          <span className="brand-dot" aria-hidden="true" />
          <span className="brand-name">Krik<em>buzz</em></span>
          <span className={status[1]}>{status[0]}</span>
        </button>

        <nav className="nav-links" aria-label="Main navigation">
          {LINKS.map(([id, label]) => (
            <button key={id} type="button" aria-current={activeTab === id ? 'page' : undefined} onClick={() => onOpenTab(id)}>
              {label}
            </button>
          ))}
        </nav>

        {match && scoreboard && (
          <button type="button" className="score-pill" onClick={() => onOpenTab('live')}>
            <span>{short(match.battingTeam)} v {short(match.bowlingTeam)}</span>
            <strong>{scoreboard.runs}/{scoreboard.wickets}</strong>
            <span>{scoreboard.overs} ov</span>
          </button>
        )}

        <div className="nav-actions">
          {isAuthenticated ? (
            <>
              <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
              <span className="user-chip">
                {user.name}
                <small>{isAdmin ? 'Admin' : 'Fan'}</small>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAuth('login')}>Sign in</button>
              <button type="button" className="btn btn-primary btn-sm join" onClick={() => onAuth('signup')}>Create account</button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}