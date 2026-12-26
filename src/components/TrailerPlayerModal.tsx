import { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { MovieDetail } from '../types';
import { useDialogLightDismiss } from '../utils/dialog';

interface TrailerPlayerModalProps {
  movie: MovieDetail | null;
  onClose: () => void;
}

export function TrailerPlayerModal({ movie, onClose }: TrailerPlayerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (movie?.trailer) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [movie]);

  const trailer = movie?.trailer;

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog wq-dialog-video"
      closedby="any"
      aria-labelledby="trailer-modal-title"
    >
      {movie && trailer && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.85rem 1.2rem',
              background: 'rgba(7, 8, 12, 0.96)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <h1 id="trailer-modal-title" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {movie.title} — {trailer.name}
              </h1>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {trailer.url && (
                <a
                  href={trailer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost"
                  style={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'none', borderRadius: 999 }}
                >
                  Open <ExternalLink size={13} />
                </a>
              )}
              <button
                type="button"
                className="btn-icon"
                onClick={onClose}
                aria-label="Close trailer player"
                autoFocus
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="video-aspect">
            {trailer.site === 'YouTube' && trailer.key ? (
              <iframe
                key={trailer.key}
                src={`https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&rel=0&modestbranding=1`}
                title={`${movie.title} Official Trailer`}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
              />
            ) : trailer.url ? (
              <video
                key={trailer.url}
                src={trailer.url}
                controls
                autoPlay
                playsInline
              />
            ) : null}
          </div>
        </div>
      )}
    </dialog>
  );
}
