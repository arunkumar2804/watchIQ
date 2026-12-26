import { useEffect, useRef, useState } from 'react';
import { Play, RefreshCw, Shuffle, Sparkles, Star, X } from 'lucide-react';
import { api } from '../api';
import type { MoodItem, MovieDetail, MovieSummary } from '../types';
import { useDialogLightDismiss } from '../utils/dialog';

interface SurpriseMeModalProps {
  open: boolean;
  moods: MoodItem[];
  onClose: () => void;
  onSelectMovie: (movie: MovieSummary) => void;
}

export function SurpriseMeModal({ open, moods, onClose, onSelectMovie }: SurpriseMeModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedMood, setSelectedMood] = useState<string>('');
  const [movie, setMovie] = useState<MovieDetail | MovieSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useDialogLightDismiss(dialogRef, onClose);

  const roll = async (mood?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.surpriseMe(mood || undefined);
      setMovie(res.movie);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch a recommendation.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      roll(selectedMood);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog wq-dialog-narrow"
      closedby="any"
      aria-labelledby="surprise-title"
    >
      <div className="modal-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 id="surprise-title" style={{ fontSize: '1.45rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shuffle size={20} color="var(--accent-gold-bright)" /> Surprise Me
          </h1>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close surprise picker">
            <X size={18} />
          </button>
        </div>

        <div className="selectable-chips">
          <button
            type="button"
            className={`choice-chip${selectedMood === '' ? ' selected' : ''}`}
            style={{ padding: '0.32rem 0.72rem', fontSize: '0.78rem' }}
            onClick={() => {
              setSelectedMood('');
              roll('');
            }}
          >
            Any Mood
          </button>
          {moods.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`choice-chip${selectedMood === m.id ? ' selected' : ''}`}
              style={{ padding: '0.32rem 0.72rem', fontSize: '0.78rem' }}
              onClick={() => {
                setSelectedMood(m.id);
                roll(m.id);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <div className="skeleton" style={{ width: 120, height: 180, flexShrink: 0 }} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="skeleton" style={{ height: 24, width: '80%' }} />
              <div className="skeleton" style={{ height: 16, width: '50%' }} />
              <div className="skeleton" style={{ height: 64, width: '100%' }} />
            </div>
          </div>
        ) : error ? (
          <p style={{ color: '#fda4af', fontSize: '0.88rem' }}>{error}</p>
        ) : movie ? (
          <div
            style={{
              display: 'flex',
              gap: '1.15rem',
              padding: '1rem',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-surface)',
              border: '1px solid var(--accent-gold-border)',
            }}
          >
            <div
              style={{
                width: 118,
                aspectRatio: '2 / 3',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
                background: 'var(--bg-deep)',
                flexShrink: 0,
              }}
            >
              {movie.posterUrl && (
                <img
                  src={movie.posterUrl}
                  alt={movie.title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {movie.matchScore && (
                  <span className="badge badge-iq">
                    <Sparkles size={11} /> {movie.matchScore}% Match
                  </span>
                )}
                {movie.rating !== null && (
                  <span className="badge badge-imdb">
                    <Star size={11} fill="currentColor" /> {movie.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <h2 style={{ fontSize: '1.25rem' }}>{movie.title}</h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {movie.year || 'TBA'} · {movie.genres.slice(0, 2).join(', ')}
              </div>
              <p
                style={{
                  fontSize: '0.84rem',
                  color: 'var(--text-secondary)',
                  display: '-webkit-box',
                  WebkitLineClamp: 4,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {movie.overview}
              </p>
            </div>
          </div>
        ) : null}

        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => roll(selectedMood)}
            disabled={loading}
          >
            <RefreshCw size={16} /> Spin Again
          </button>
          {movie && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onSelectMovie(movie);
              }}
            >
              <Play size={16} fill="currentColor" /> Open Details
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
