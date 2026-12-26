import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LogOut, ShieldCheck, User, X } from 'lucide-react';
import type { UserRecord } from '../types';
import { useDialogLightDismiss } from '../utils/dialog';

interface AuthModalProps {
  open: boolean;
  user: UserRecord | null;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string, displayName: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function AuthModal({
  open,
  user,
  onClose,
  onLogin,
  onRegister,
  onLogout,
}: AuthModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'register') {
        await onRegister(email, password, displayName);
      } else {
        await onLogin(email, password);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog wq-dialog-narrow"
      closedby="any"
      aria-labelledby="auth-modal-title"
    >
      <div className="modal-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 id="auth-modal-title" style={{ fontSize: '1.45rem' }}>
            {user && !user.isGuest ? 'Your WatchIQ Account' : mode === 'login' ? 'Welcome Back' : 'Create WatchIQ Account'}
          </h1>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close account dialog">
            <X size={18} />
          </button>
        </div>

        {user && !user.isGuest ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div
              style={{
                padding: '1.1rem',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.9rem',
              }}
            >
              <div className="avatar-circle" style={{ width: 48, height: 48, fontSize: '1.1rem' }}>
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>{user.displayName}</div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>{user.email}</div>
                <div style={{ color: 'var(--accent-emerald)', fontSize: '0.78rem', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ShieldCheck size={13} /> Synced to persistent account database
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await onLogout();
                onClose();
              }}
            >
              <LogOut size={16} /> Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              {user?.isGuest
                ? 'You are currently browsing as a Guest. Your watchlist, ratings, and taste profile will automatically migrate into your new account!'
                : 'Sign in to access your persistent watchlist, collections, and viewing stats.'}
            </p>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className={`tab-btn${mode === 'register' ? ' active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMode('register')}
              >
                Create Account
              </button>
              <button
                type="button"
                className={`tab-btn${mode === 'login' ? ' active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => setMode('login')}
              >
                Sign In
              </button>
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="field-label">Display Name</label>
                <input
                  id="auth-name"
                  type="text"
                  className="wq-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  required
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="field-label">Email</label>
              <input
                id="auth-email"
                type="email"
                className="wq-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="field-label">Password</label>
              <input
                id="auth-password"
                type="password"
                className="wq-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={6}
                required
              />
            </div>

            {error && (
              <p style={{ color: '#fda4af', fontSize: '0.84rem' }}>{error}</p>
            )}

            <button type="submit" className="btn btn-primary" disabled={loading}>
              <User size={16} />
              {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account & Sync'}
            </button>

            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Continue as Guest
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
