import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar({ activeView, onChangeView, wsStatus = 'connecting' }) {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const statusLabel = wsStatus === 'open'
    ? 'LIVE'
    : wsStatus === 'connecting'
      ? 'SYNC'
      : 'OFFLINE';
  const statusClass = wsStatus === 'open'
    ? 'pill pill-live'
    : wsStatus === 'connecting'
      ? 'pill pill-warn'
      : 'pill pill-offline';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <button
          type="button"
          className="brand"
          onClick={() => onChangeView('match')}
        >
          <span className="brand-dot" aria-hidden="true" />
          <span className="brand-name">Krikbuzz</span>
          <span className={statusClass}>{statusLabel}</span>
        </button>

        <nav className="nav-actions" aria-label="Main navigation">
          <button
            type="button"
            className={activeView === 'match' ? 'nav-link active' : 'nav-link'}
            onClick={() => onChangeView('match')}
          >
            Match Center
          </button>

          {isAuthenticated ? (
            <div className="user-menu">
              <span className="user-chip">
                {user.name}
                <span className={isAdmin ? 'pill pill-admin' : 'pill pill-fan'}>
                  {isAdmin ? 'ADMIN' : 'FAN'}
                </span>
              </span>
              <button type="button" className="btn btn-ghost" onClick={logout}>
                Log out
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onChangeView('auth')}
            >
              Sign in
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
