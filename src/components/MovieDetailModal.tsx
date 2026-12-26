import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Eye,
  Film,
  FolderPlus,
  Heart,
  Play,
  Sparkles,
  Star,
  ThumbsDown,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  CollectionRecord,
  MovieDetail,
  MovieSummary,
  WatchlistEntry,
} from '../types';
import { formatCurrency, formatRuntime, getLanguageName, useDialogLightDismiss } from '../utils/dialog';
import { MovieCarousel } from './MovieCarousel';

interface MovieDetailModalProps {
  movie: MovieSummary | null;
  region: string;
  watchlistMap: Map<string, WatchlistEntry>;
  collections: CollectionRecord[];
  onClose: () => void;
  onSelectMovie: (movie: MovieSummary) => void;
  onWatchTrailer: (detail: MovieDetail) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
  onToggleWatched: (movie: MovieSummary) => void;
  onToggleLike: (movie: MovieSummary) => void;
  onToggleDislike: (movie: MovieSummary) => void;
  onRateMovie: (movie: MovieSummary, rating: number | null) => void;
  onSaveNote: (movie: MovieSummary, note: string) => void;
  onAddToCollection: (collectionId: string, movie: MovieSummary) => void;
  onCreateCollectionPrompt: (movie: MovieSummary) => void;
}

export function MovieDetailModal({
  movie,
  region,
  watchlistMap,
  collections,
  onClose,
  onSelectMovie,
  onWatchTrailer,
  onToggleWatchlist,
  onToggleWatched,
  onToggleLike,
  onToggleDislike,
  onRateMovie,
  onSaveNote,
  onAddToCollection,
  onCreateCollectionPrompt,
}: MovieDetailModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const revealTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bgVideoReady, setBgVideoReady] = useState(false);
  const [bgMuted, setBgMuted] = useState(true);
  const [showColMenu, setShowColMenu] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (movie) {
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
    } else if (dialog.open) {
      dialog.close();
    }
  }, [movie]);

  useEffect(() => {
    if (!movie) {
      setDetail(null);
      setBgVideoReady(false);
      setShowColMenu(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setBgVideoReady(false);
    setBgMuted(true);
    setShowColMenu(false);

    const existingNote = watchlistMap.get(movie.id)?.reviewNote || '';
    setNoteDraft(existingNote);

    api
      .getMovieDetails(movie.id, region)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load full movie details.');
          setLoading(false);
        }
      });

    const clearTimers = () => {
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };

    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [movie?.id, region]);

  // Listen for YouTube's PLAYING state (infoDelivery.playerState === 1) so the trailer only fades in
  // AFTER playback actually begins and initial YouTube controls/title chrome have faded away
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.origin.includes('youtube')) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        const playerState =
          data?.event === 'onStateChange'
            ? data.info
            : data?.event === 'infoDelivery'
              ? data.info?.playerState
              : undefined;
        if (playerState === 1 && !revealTimerRef.current) {
          if (fallbackTimerRef.current) {
            window.clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
          // Wait briefly after playback starts so YouTube's startup UI bar finishes auto-hiding
          revealTimerRef.current = window.setTimeout(() => {
            setBgVideoReady(true);
          }, 900);
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!movie) {
    return <dialog ref={dialogRef} className="wq-dialog wq-dialog-wide" aria-label="Movie details" />;
  }

  const active = detail || movie;
  const entry = watchlistMap.get(movie.id);
  const trailer = detail?.trailer || null;
  const isYoutubeTrailer = trailer?.site === 'YouTube' && Boolean(trailer.key);
  const directPreviewUrl =
    (trailer?.site === 'iTunes' || trailer?.site === 'Direct' ? trailer.url : null) ||
    active.previewVideoUrl ||
    null;

  const youtubeBgSrc =
    isYoutubeTrailer && trailer?.key
      ? `https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&mute=1&controls=0&fs=0&cc_load_policy=0&loop=1&playlist=${trailer.key}&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3&disablekb=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`
      : null;

  const hasCoverVideo = Boolean(youtubeBgSrc || directPreviewUrl);

  const toggleCoverAudio = () => {
    const nextMuted = !bgMuted;
    setBgMuted(nextMuted);
    if (directPreviewUrl && videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      }
    } else if (youtubeBgSrc && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: nextMuted ? 'mute' : 'unMute',
          args: '',
        }),
        '*'
      );
      if (!nextMuted) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setVolume', args: [85] }),
          '*'
        );
      }
    }
  };

  const runtimeStr = formatRuntime(active.runtime);
  const wp = detail?.watchProviders;
  const hasAnyProviders = Boolean(
    wp && (wp.flatrate.length || wp.free.length || wp.rent.length || wp.buy.length)
  );

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog wq-dialog-wide"
      closedby="any"
      aria-labelledby="detail-modal-title"
    >
      <div className="dialog-close-bar">
        <button
          type="button"
          className="dialog-close-btn"
          onClick={onClose}
          aria-label="Close movie details"
          autoFocus
        >
          <X size={20} />
        </button>
      </div>

      {/* IMMERSIVE HERO WITH MUTED AUTOPLAYING TRAILER BACKGROUND */}
      <div className="detail-hero">
        <div className="detail-media-layer" aria-hidden="true">
          {(active.backdropUrl || active.posterUrl) && (
            <img
              src={active.backdropUrl || active.posterUrl || ''}
              alt=""
              className={`detail-poster-bg${bgVideoReady && hasCoverVideo ? ' hidden' : ''}`}
            />
          )}

          {youtubeBgSrc && (
            <iframe
              ref={iframeRef}
              key={youtubeBgSrc}
              src={youtubeBgSrc}
              className={`detail-trailer-bg${bgVideoReady ? ' ready' : ''}${!bgMuted ? ' unmuted' : ''}`}
              title={`${active.title} background trailer`}
              tabIndex={-1}
              aria-hidden="true"
              allow="autoplay; encrypted-media; picture-in-picture"
              onLoad={() => {
                // Subscribe to YouTube IFrame API events via postMessage
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'listening', id: 1 }),
                  '*'
                );
                // Safe fallback if postMessage is blocked
                if (!fallbackTimerRef.current) {
                  fallbackTimerRef.current = window.setTimeout(() => {
                    setBgVideoReady(true);
                  }, 4200);
                }
              }}
            />
          )}

          {!youtubeBgSrc && directPreviewUrl && (
            <video
              ref={videoRef}
              key={directPreviewUrl}
              src={directPreviewUrl}
              className={`detail-trailer-bg${bgVideoReady ? ' ready' : ''}${!bgMuted ? ' unmuted' : ''}`}
              autoPlay
              muted={bgMuted}
              loop
              playsInline
              controls={false}
              disablePictureInPicture
              controlsList="nodownload nofullscreen noremoteplayback"
              onPlaying={() => setBgVideoReady(true)}
              onCanPlay={() => setBgVideoReady(true)}
            />
          )}
        </div>

        <div className="detail-hero-gradient" aria-hidden="true" />

        {hasCoverVideo && bgVideoReady && (
          <button
            type="button"
            className="cover-audio-btn"
            onClick={toggleCoverAudio}
            aria-label={bgMuted ? 'Unmute background trailer' : 'Mute background trailer'}
          >
            {bgMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            <span>{bgMuted ? 'Unmute' : 'Mute'}</span>
          </button>
        )}

        <div className="detail-hero-content">
          <div className="hero-meta-row">
            {active.matchScore && (
              <span className="badge badge-iq">
                <Sparkles size={12} /> {active.matchScore}% Match
              </span>
            )}
            {detail?.rated && <span className="badge badge-neutral">{detail.rated}</span>}
            {active.year && <span className="badge badge-neutral">{active.year}</span>}
            {runtimeStr && <span className="badge badge-neutral">{runtimeStr}</span>}
            {active.language && (
              <span className="badge badge-neutral">{getLanguageName(active.language)}</span>
            )}
            {active.genres.slice(0, 3).map((g) => (
              <span key={g} className="badge badge-neutral">
                {g}
              </span>
            ))}
          </div>

          <h1 id="detail-modal-title" className="detail-title">
            {active.title}
          </h1>

          {detail?.tagline && <p className="detail-tagline">&ldquo;{detail.tagline}&rdquo;</p>}

          <div className="hero-actions" style={{ marginTop: 6 }}>
            {trailer && detail ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onWatchTrailer(detail)}
              >
                <Volume2 size={18} /> Watch Trailer
              </button>
            ) : (
              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                  `${active.title} ${active.year || ''} official trailer`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
                style={{ textDecoration: 'none' }}
              >
                <Play size={16} fill="currentColor" /> Find Trailer on YouTube
              </a>
            )}

            <button
              type="button"
              className={`btn ${entry?.inWatchlist ? 'btn-iq' : 'btn-secondary'}`}
              onClick={() => onToggleWatchlist(active)}
            >
              {entry?.inWatchlist ? <Check size={17} /> : <Bookmark size={17} />}
              {entry?.inWatchlist ? 'In Watchlist' : 'Watchlist'}
            </button>

            <button
              type="button"
              className={`btn-icon${entry?.watched ? ' active-emerald' : ''}`}
              onClick={() => onToggleWatched(active)}
              title={entry?.watched ? 'Marked as watched' : 'Mark as watched'}
              aria-label={entry?.watched ? 'Mark as unwatched' : 'Mark as watched'}
            >
              <Eye size={17} />
            </button>

            <button
              type="button"
              className={`btn-icon${entry?.liked ? ' active-rose' : ''}`}
              onClick={() => onToggleLike(active)}
              title={entry?.liked ? 'Liked' : 'Like movie'}
              aria-label={entry?.liked ? 'Unlike movie' : 'Like movie'}
            >
              <Heart size={17} fill={entry?.liked ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              className={`btn-icon${entry?.disliked ? ' active-rose' : ''}`}
              onClick={() => onToggleDislike(active)}
              title={entry?.disliked ? 'Disliked' : 'Dislike movie'}
              aria-label={entry?.disliked ? 'Remove dislike' : 'Dislike movie'}
            >
              <ThumbsDown size={17} />
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShowColMenu((v) => !v)}
                title="Add to custom collection"
                aria-label="Add to custom collection"
              >
                <FolderPlus size={17} />
              </button>

              {showColMenu && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '115%',
                    left: 0,
                    minWidth: 220,
                    padding: '0.5rem',
                    borderRadius: '14px',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-strong)',
                    boxShadow: 'var(--shadow-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                    zIndex: 30,
                  }}
                >
                  {collections.map((col) => {
                    const exists = col.movies.some((m) => m.id === active.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        className="btn-ghost"
                        style={{
                          justifyContent: 'space-between',
                          borderRadius: '8px',
                          fontSize: '0.84rem',
                          padding: '0.45rem 0.65rem',
                          width: '100%',
                        }}
                        onClick={() => {
                          onAddToCollection(col.id, active);
                          setShowColMenu(false);
                        }}
                      >
                        <span>{col.name}</span>
                        {exists && <Check size={14} color="var(--accent-emerald)" />}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="btn-iq"
                    style={{
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      padding: '0.45rem 0.65rem',
                      marginTop: 4,
                      border: 'none',
                    }}
                    onClick={() => {
                      setShowColMenu(false);
                      onCreateCollectionPrompt(active);
                    }}
                  >
                    + New Collection
                  </button>
                </div>
              )}
            </div>
          </div>

          {!loading && !trailer && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Official embedded trailer unavailable — use the button above to watch on YouTube.
            </p>
          )}
          {hasCoverVideo && bgVideoReady && (
            <p style={{ fontSize: '0.76rem', color: 'rgba(255,255,255,0.68)' }}>
              {bgMuted ? 'Muted trailer playing in background · Tap Unmute for audio' : 'Trailer audio active · Tap Mute to silence'}
            </p>
          )}
        </div>
      </div>

      {/* DETAIL BODY */}
      <div className="detail-body">
        {error && (
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(251, 113, 133, 0.12)',
              border: '1px solid rgba(251, 113, 133, 0.3)',
              color: '#fecdd3',
              fontSize: '0.88rem',
            }}
          >
            {error}
          </div>
        )}

        {/* Ratings Strip */}
        <div className="ratings-strip">
          {detail?.imdbRating && (
            <div className="rating-card">
              <span className="rating-card-source">IMDb</span>
              <span className="rating-card-val" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Star size={16} fill="currentColor" /> {detail.imdbRating}/10
              </span>
              {detail.imdbVotes && (
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  {detail.imdbVotes} votes
                </span>
              )}
            </div>
          )}
          {detail?.rottenTomatoes && (
            <div className="rating-card">
              <span className="rating-card-source">Rotten Tomatoes</span>
              <span className="rating-card-val" style={{ color: '#fb7185' }}>
                {detail.rottenTomatoes}
              </span>
            </div>
          )}
          {detail?.metacritic && (
            <div className="rating-card">
              <span className="rating-card-source">Metacritic</span>
              <span className="rating-card-val" style={{ color: '#34d399' }}>
                {detail.metacritic}
              </span>
            </div>
          )}
          {!detail?.imdbRating && active.rating !== null && (
            <div className="rating-card">
              <span className="rating-card-source">{active.ratingSource || 'Rating'}</span>
              <span className="rating-card-val" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Star size={16} fill="currentColor" /> {active.rating.toFixed(1)}/10
              </span>
            </div>
          )}
          {entry?.personalRating && (
            <div className="rating-card" style={{ borderColor: 'var(--accent-iq-border)' }}>
              <span className="rating-card-source">Your Rating</span>
              <span className="rating-card-val" style={{ color: 'var(--accent-iq)' }}>
                {entry.personalRating}/10
              </span>
            </div>
          )}
        </div>

        <div className="detail-columns">
          {/* Left column: Synopsis, Credits, Personal Rating & Note */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div>
              <h2 style={{ fontSize: '1.08rem', marginBottom: '0.5rem' }}>Synopsis</h2>
              <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65, fontSize: '0.96rem' }}>
                {active.overview}
              </p>
              {detail?.awards && (
                <p style={{ marginTop: '0.75rem', fontSize: '0.84rem', color: 'var(--accent-gold-bright)' }}>
                  🏆 {detail.awards}
                </p>
              )}
            </div>

            {(detail?.directors?.length || detail?.writers?.length || active.director) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', fontSize: '0.88rem' }}>
                <div>
                  <div className="field-label">Director</div>
                  <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                    {detail?.directors?.length ? detail.directors.join(', ') : active.director}
                  </div>
                </div>
                {detail?.writers?.length ? (
                  <div>
                    <div className="field-label">Writers</div>
                    <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                      {detail.writers.join(', ')}
                    </div>
                  </div>
                ) : null}
                {detail?.revenue ? (
                  <div>
                    <div className="field-label">Box Office</div>
                    <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                      {formatCurrency(detail.revenue)}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Personal Rating & Quick Note */}
            <div
              style={{
                padding: '1.1rem',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="field-label" style={{ margin: 0 }}>
                  Rate This Movie (1–10)
                </span>
                {entry?.personalRating && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem' }}
                    onClick={() => onRateMovie(active, null)}
                  >
                    Clear rating
                  </button>
                )}
              </div>
              <div className="user-rating-stars" role="group" aria-label="Personal rating">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`star-num-btn${entry?.personalRating === n ? ' selected' : ''}`}
                    onClick={() => onRateMovie(active, n)}
                    aria-label={`Rate ${n} out of 10`}
                    aria-pressed={entry?.personalRating === n}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div>
                <label htmlFor="movie-note-input" className="field-label">
                  Personal Note
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    id="movie-note-input"
                    type="text"
                    className="wq-input"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="What did you think? Saves directly to your profile…"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onSaveNote(active, noteDraft)}
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: Where to Watch */}
          <div className="providers-panel">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: 7 }}>
                <Tv size={17} color="var(--accent-gold-bright)" /> Where to Watch
              </h2>
              <span className="badge badge-neutral">{wp?.region || region}</span>
            </div>

            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="skeleton" style={{ height: 34, width: '100%' }} />
                <div className="skeleton" style={{ height: 34, width: '75%' }} />
              </div>
            ) : hasAnyProviders && wp ? (
              <>
                {wp.flatrate.length > 0 && (
                  <div>
                    <div className="field-label">Stream</div>
                    <div className="provider-logos">
                      {wp.flatrate.map((p) => (
                        <span key={p.providerId} className="provider-chip">
                          {p.logoUrl && <img src={p.logoUrl} alt="" />}
                          {p.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {wp.free.length > 0 && (
                  <div>
                    <div className="field-label">Free</div>
                    <div className="provider-logos">
                      {wp.free.map((p) => (
                        <span key={p.providerId} className="provider-chip">
                          {p.logoUrl && <img src={p.logoUrl} alt="" />}
                          {p.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {(wp.rent.length > 0 || wp.buy.length > 0) && (
                  <div>
                    <div className="field-label">Rent / Buy</div>
                    <div className="provider-logos">
                      {[...wp.rent, ...wp.buy]
                        .filter((p, idx, arr) => arr.findIndex((x) => x.providerId === p.providerId) === idx)
                        .slice(0, 6)
                        .map((p) => (
                          <span key={p.providerId} className="provider-chip">
                            {p.logoUrl && <img src={p.logoUrl} alt="" />}
                            {p.name}
                          </span>
                        ))}
                    </div>
                  </div>
                )}
                {wp.link && (
                  <a
                    href={wp.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.82rem', minHeight: 36, textDecoration: 'none' }}
                  >
                    View all providers <ExternalLink size={14} />
                  </a>
                )}
              </>
            ) : (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Streaming availability not reported for {region}. Connect a TMDB API key in Settings
                to unlock live regional JustWatch streaming platforms.
              </p>
            )}

            {detail?.imdbId && (
              <a
                href={`https://www.imdb.com/title/${detail.imdbId}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost"
                style={{ fontSize: '0.82rem', justifyContent: 'flex-start', textDecoration: 'none' }}
              >
                Open on IMDb <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>

        {/* Cast */}
        {detail?.castMembers && detail.castMembers.length > 0 && (
          <div>
            <h2 style={{ fontSize: '1.15rem', marginBottom: '0.9rem' }}>Cast</h2>
            <div className="cast-grid">
              {detail.castMembers.map((member) => (
                <div key={member.id} className="cast-card">
                  {member.profileUrl ? (
                    <img
                      src={member.profileUrl}
                      alt={member.name}
                      className="cast-photo"
                      loading="lazy"
                    />
                  ) : (
                    <div
                      className="cast-photo"
                      style={{ display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}
                    >
                      <Film size={22} />
                    </div>
                  )}
                  <span className="cast-name">{member.name}</span>
                  <span className="cast-role">{member.character}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Similar Movies */}
        {detail?.similar && detail.similar.length > 0 && (
          <div style={{ margin: '0 calc(-1 * clamp(1.25rem, 3vw, 2.5rem))' }}>
            <MovieCarousel
              title="More Like This"
              subtitle="Similar themes, tone, and audience favorites"
              movies={detail.similar}
              watchlistMap={watchlistMap}
              onSelectMovie={onSelectMovie}
              onToggleWatchlist={onToggleWatchlist}
              onToggleWatched={onToggleWatched}
              onToggleLike={onToggleLike}
              onToggleDislike={onToggleDislike}
            />
          </div>
        )}
      </div>
    </dialog>
  );
}
