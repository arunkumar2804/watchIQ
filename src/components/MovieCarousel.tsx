import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MovieSummary, WatchlistEntry } from '../types';
import { MovieCard } from './MovieCard';

interface MovieCarouselProps {
  title: string;
  subtitle?: string;
  movies: MovieSummary[];
  watchlistMap: Map<string, WatchlistEntry>;
  onSelectMovie: (movie: MovieSummary) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
  onToggleWatched: (movie: MovieSummary) => void;
  onToggleLike: (movie: MovieSummary) => void;
  onToggleDislike: (movie: MovieSummary) => void;
  action?: React.ReactNode;
}

export function MovieCarousel({
  title,
  subtitle,
  movies,
  watchlistMap,
  onSelectMovie,
  onToggleWatchlist,
  onToggleWatched,
  onToggleLike,
  onToggleDislike,
  action,
}: MovieCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [statusMsg, setStatusMsg] = useState('');

  if (movies.length === 0) return null;

  const scrollByStep = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const distance = Math.max(300, track.clientWidth * 0.78) * direction;
    track.scrollBy({
      left: distance,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    setStatusMsg(`Scrolled ${direction === 1 ? 'forward' : 'back'} in ${title}`);
  };

  return (
    <section
      className="section"
      aria-roledescription="carousel"
      aria-label={title}
    >
      <div className="section-header">
        <div>
          <h2 className="section-title">{title}</h2>
          {subtitle && <p className="section-subtitle">{subtitle}</p>}
        </div>
        {action}
      </div>

      <div className="carousel-wrapper">
        <button
          type="button"
          className="carousel-nav-btn prev"
          onClick={() => scrollByStep(-1)}
          aria-label={`Previous movies in ${title}`}
        >
          <ChevronLeft size={22} />
        </button>

        <button
          type="button"
          className="carousel-nav-btn next"
          onClick={() => scrollByStep(1)}
          aria-label={`Next movies in ${title}`}
        >
          <ChevronRight size={22} />
        </button>

        <div
          ref={trackRef}
          className="carousel-track"
          tabIndex={0}
          role="group"
          aria-label={`${title} movies`}
        >
          {movies.map((movie, idx) => (
            <div
              key={movie.id}
              className="carousel-slide"
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} of ${movies.length}: ${movie.title}`}
            >
              <MovieCard
                movie={movie}
                entry={watchlistMap.get(movie.id)}
                onSelect={onSelectMovie}
                onToggleWatchlist={onToggleWatchlist}
                onToggleWatched={onToggleWatched}
                onToggleLike={onToggleLike}
                onToggleDislike={onToggleDislike}
              />
            </div>
          ))}
        </div>

        <p className="visually-hidden" role="status" aria-live="polite">
          {statusMsg}
        </p>
      </div>
    </section>
  );
}
