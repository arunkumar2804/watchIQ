import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, Globe, KeyRound, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { REGIONS, type ApiStatus } from '../types';
import { useDialogLightDismiss } from '../utils/dialog';

interface SettingsModalProps {
  open: boolean;
  apiStatus: ApiStatus | null;
  region: string;
  onRegionChange: (region: string) => Promise<void>;
  onKeysUpdated: (status: ApiStatus) => void;
  onRedoOnboarding: () => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  apiStatus,
  region,
  onRegionChange,
  onKeysUpdated,
  onRedoOnboarding,
  onClose,
}: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tmdbKey, setTmdbKey] = useState('');
  const [tmdbToken, setTmdbToken] = useState('');
  const [omdbKey, setOmdbKey] = useState('');
  const [youtubeKey, setYoutubeKey] = useState('');
  const [masked, setMasked] = useState({ tmdbApiKey: '', tmdbReadToken: '', omdbApiKey: '', youtubeApiKey: '' });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setSavedNotice(null);
      api.getMaskedKeys().then(setMasked).catch(() => {});
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSaveKeys = async () => {
    setSaving(true);
    setSavedNotice(null);
    try {
      const payload: Record<string, string> = {};
      if (tmdbKey.trim()) payload.tmdbApiKey = tmdbKey.trim();
      if (tmdbToken.trim()) payload.tmdbReadToken = tmdbToken.trim();
      if (omdbKey.trim()) payload.omdbApiKey = omdbKey.trim();
      if (youtubeKey.trim()) payload.youtubeApiKey = youtubeKey.trim();

      const updatedStatus = await api.saveKeys(payload);
      onKeysUpdated(updatedStatus);
      setTmdbKey('');
      setTmdbToken('');
      setOmdbKey('');
      setYoutubeKey('');
      api.getMaskedKeys().then(setMasked).catch(() => {});
      setSavedNotice('API configuration saved! Refreshing live feeds…');
    } catch (err) {
      setSavedNotice(err instanceof Error ? err.message : 'Failed to save API keys.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog wq-dialog-narrow"
      closedby="any"
      aria-labelledby="settings-title"
    >
      <div className="modal-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 id="settings-title" style={{ fontSize: '1.45rem' }}>
            Settings &amp; Live APIs
          </h1>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </div>

        {/* Status overview */}
        <div
          style={{
            padding: '0.95rem 1.05rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            fontSize: '0.84rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <Database
              size={15}
              color={apiStatus?.persistent === false ? '#fb7185' : 'var(--accent-emerald)'}
            />
            Storage: {apiStatus?.dbPath || (apiStatus?.database === 'postgres' ? 'PostgreSQL Cloud DB' : 'SQLite Persistent DB')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: 4 }}>
            <span className={`badge ${apiStatus?.tmdbConfigured ? 'badge-emerald' : 'badge-neutral'}`}>
              TMDB: {apiStatus?.tmdbConfigured ? 'Connected' : 'Keyless Fallback'}
            </span>
            <span className={`badge ${apiStatus?.omdbConfigured ? 'badge-emerald' : 'badge-neutral'}`}>
              OMDb IMDb: {apiStatus?.omdbConfigured ? 'Connected' : 'Not set'}
            </span>
            <span className={`badge ${apiStatus?.youtubeConfigured ? 'badge-emerald' : 'badge-neutral'}`}>
              YouTube: {apiStatus?.youtubeConfigured ? 'Connected' : 'Optional'}
            </span>
          </div>
        </div>

        {/* Region selector */}
        <div>
          <label htmlFor="region-select" className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Globe size={13} /> Streaming Region (&ldquo;Where to Watch&rdquo;)
          </label>
          <select
            id="region-select"
            className="wq-select"
            value={region}
            onChange={(e) => onRegionChange(e.target.value)}
          >
            {REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label} ({r.code})
              </option>
            ))}
          </select>
        </div>

        {/* Live API Keys */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.92rem' }}>
            <KeyRound size={15} color="var(--accent-gold-bright)" /> Connect Live Movie API Keys
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Keys are stored securely in the local SQLite server config (never exposed to clients).
            Without keys, WatchIQ still fetches live movies via Apple iTunes &amp; IMDb Suggestions.
          </p>

          <div>
            <label htmlFor="tmdb-key" className="field-label">
              TMDB API Key (v3) {masked.tmdbApiKey && `· Saved: ${masked.tmdbApiKey}`}
            </label>
            <input
              id="tmdb-key"
              type="password"
              className="wq-input"
              value={tmdbKey}
              onChange={(e) => setTmdbKey(e.target.value)}
              placeholder="Paste TMDB v3 API key…"
            />
          </div>

          <div>
            <label htmlFor="tmdb-token" className="field-label">
              Or TMDB Read Access Token (v4) {masked.tmdbReadToken && `· Saved: ${masked.tmdbReadToken}`}
            </label>
            <input
              id="tmdb-token"
              type="password"
              className="wq-input"
              value={tmdbToken}
              onChange={(e) => setTmdbToken(e.target.value)}
              placeholder="Optional Bearer token…"
            />
          </div>

          <div>
            <label htmlFor="omdb-key" className="field-label">
              OMDb API Key (exact IMDb ratings &amp; RT) {masked.omdbApiKey && `· Saved: ${masked.omdbApiKey}`}
            </label>
            <input
              id="omdb-key"
              type="password"
              className="wq-input"
              value={omdbKey}
              onChange={(e) => setOmdbKey(e.target.value)}
              placeholder="Paste OMDb API key…"
            />
          </div>

          <div>
            <label htmlFor="yt-key" className="field-label">
              YouTube Data API Key (optional trailer fallback) {masked.youtubeApiKey && `· Saved: ${masked.youtubeApiKey}`}
            </label>
            <input
              id="yt-key"
              type="password"
              className="wq-input"
              value={youtubeKey}
              onChange={(e) => setYoutubeKey(e.target.value)}
              placeholder="Optional YouTube v3 key…"
            />
          </div>

          {savedNotice && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent-emerald)', fontSize: '0.84rem' }}>
              <CheckCircle2 size={15} /> {savedNotice}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSaveKeys}
            disabled={saving || (!tmdbKey && !tmdbToken && !omdbKey && !youtubeKey)}
          >
            {saving ? 'Saving…' : 'Save & Activate Live Keys'}
          </button>
        </div>

        <hr style={{ border: 0, borderTop: '1px solid var(--border-subtle)' }} />

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            onClose();
            onRedoOnboarding();
          }}
        >
          <Sparkles size={16} /> Update My Taste Preferences
        </button>
      </div>
    </dialog>
  );
}
