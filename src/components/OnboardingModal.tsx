import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Search, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { ALL_GENRES, ALL_LANGUAGES, type MovieSummary, type UserPreferences } from '../types';
import { useDialogLightDismiss } from '../utils/dialog';

interface OnboardingModalProps {
  open: boolean;
  initialPrefs: UserPreferences | null;
  onComplete: (prefs: Partial<UserPreferences>) => Promise<void>;
  onClose: () => void;
}

export function OnboardingModal({ open, initialPrefs, onComplete, onClose }: OnboardingModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [genres, setGenres] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>(['en']);
  const [actors, setActors] = useState<string[]>([]);
  const [selectedMovies, setSelectedMovies] = useState<UserPreferences['favoriteMovies']>([]);

  const [suggestedActors, setSuggestedActors] = useState<Array<{ id: string; name: string; imageUrl: string | null }>>([]);
  const [customActor, setCustomActor] = useState('');
  const [movieQuery, setMovieQuery] = useState('');
  const [movieResults, setMovieResults] = useState<MovieSummary[]>([]);
  const [saving, setSaving] = useState(false);

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setStep(0);
      setGenres(initialPrefs?.favoriteGenres || []);
      setLanguages(initialPrefs?.favoriteLanguages?.length ? initialPrefs.favoriteLanguages : ['en']);
      setActors(initialPrefs?.favoriteActors || []);
      setSelectedMovies(initialPrefs?.favoriteMovies || []);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialPrefs]);

  useEffect(() => {
    if (!open || step !== 2 || suggestedActors.length > 0) return;
    api
      .getOnboardingActors()
      .then((res) => setSuggestedActors(res.actors))
      .catch(() => {});
  }, [open, step, suggestedActors.length]);

  useEffect(() => {
    if (!open || step !== 3) return;
    const term = movieQuery.trim() || genres[0] || 'inception';
    const timer = setTimeout(() => {
      api
        .discover({ q: term })
        .then((res) => setMovieResults(res.movies.slice(0, 12)))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [open, step, movieQuery, genres]);

  const toggle = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const toggleMovie = (m: MovieSummary) => {
    const exists = selectedMovies.some((x) => x.id === m.id);
    if (exists) {
      setSelectedMovies(selectedMovies.filter((x) => x.id !== m.id));
    } else {
      setSelectedMovies([
        ...selectedMovies,
        { id: m.id, title: m.title, posterUrl: m.posterUrl, genres: m.genres, year: m.year },
      ]);
    }
  };

  const addCustomActor = () => {
    const trimmed = customActor.trim();
    if (!trimmed) return;
    if (!actors.includes(trimmed)) setActors([...actors, trimmed]);
    setCustomActor('');
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onComplete({
        onboardingCompleted: true,
        favoriteGenres: genres,
        favoriteLanguages: languages,
        favoriteActors: actors,
        favoriteMovies: selectedMovies,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const steps = ['Genres', 'Languages', 'Actors', 'Movies'];

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog"
      closedby="any"
      aria-labelledby="onboarding-title"
    >
      <div className="modal-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
          <div>
            <span className="badge badge-iq" style={{ marginBottom: 8 }}>
              <Sparkles size={12} /> WatchIQ Taste Profile
            </span>
            <h1 id="onboarding-title" style={{ fontSize: '1.65rem' }}>
              {step === 0 && 'Which genres move you?'}
              {step === 1 && 'Which cinema languages do you love?'}
              {step === 2 && 'Pick a few favourite actors'}
              {step === 3 && 'Select movies you already love'}
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 4 }}>
              Step {step + 1} of {steps.length} — WatchIQ personalizes every recommendation from your taste.
            </p>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Skip taste setup"
          >
            <X size={18} />
          </button>
        </div>

        <div className="step-progress" aria-hidden="true">
          {steps.map((label, i) => (
            <div key={label} className={`step-bar${i <= step ? ' filled' : ''}`} />
          ))}
        </div>

        {/* STEP 0: GENRES */}
        {step === 0 && (
          <div className="selectable-chips">
            {ALL_GENRES.map((genre) => {
              const selected = genres.includes(genre);
              return (
                <button
                  key={genre}
                  type="button"
                  className={`choice-chip${selected ? ' selected' : ''}`}
                  onClick={() => toggle(genres, setGenres, genre)}
                  aria-pressed={selected}
                >
                  {selected && <Check size={14} style={{ marginRight: 5, verticalAlign: -2 }} />}
                  {genre}
                </button>
              );
            })}
          </div>
        )}

        {/* STEP 1: LANGUAGES */}
        {step === 1 && (
          <div className="selectable-chips">
            {ALL_LANGUAGES.map((lang) => {
              const selected = languages.includes(lang.code);
              return (
                <button
                  key={lang.code}
                  type="button"
                  className={`choice-chip${selected ? ' selected' : ''}`}
                  onClick={() => toggle(languages, setLanguages, lang.code)}
                  aria-pressed={selected}
                >
                  {selected && <Check size={14} style={{ marginRight: 5, verticalAlign: -2 }} />}
                  {lang.label}
                </button>
              );
            })}
          </div>
        )}

        {/* STEP 2: ACTORS */}
        {step === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                className="wq-input"
                value={customActor}
                onChange={(e) => setCustomActor(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomActor();
                  }
                }}
                placeholder="Type any actor name and press Add…"
              />
              <button type="button" className="btn btn-secondary" onClick={addCustomActor}>
                Add
              </button>
            </div>

            {actors.length > 0 && (
              <div className="selectable-chips">
                {actors.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="choice-chip selected"
                    onClick={() => toggle(actors, setActors, a)}
                  >
                    {a} ×
                  </button>
                ))}
              </div>
            )}

            <div className="actor-pick-grid">
              {suggestedActors.map((actor) => {
                const selected = actors.includes(actor.name);
                return (
                  <button
                    key={actor.id}
                    type="button"
                    className={`actor-pick-card${selected ? ' selected' : ''}`}
                    onClick={() => toggle(actors, setActors, actor.name)}
                    aria-pressed={selected}
                  >
                    {actor.imageUrl ? (
                      <img src={actor.imageUrl} alt="" />
                    ) : (
                      <div className="actor-pick-avatar">
                        {actor.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span>{actor.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 3: LIVE SEED MOVIES */}
        {step === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                className="wq-input"
                style={{ paddingLeft: '2.5rem' }}
                value={movieQuery}
                onChange={(e) => setMovieQuery(e.target.value)}
                placeholder="Search favorite movies from the live database…"
              />
            </div>

            {selectedMovies.length > 0 && (
              <div className="selectable-chips">
                {selectedMovies.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="choice-chip selected"
                    onClick={() =>
                      setSelectedMovies(selectedMovies.filter((x) => x.id !== m.id))
                    }
                  >
                    {m.title} ×
                  </button>
                ))}
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                gap: '0.7rem',
              }}
            >
              {movieResults.map((m) => {
                const selected = selectedMovies.some((x) => x.id === m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMovie(m)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      textAlign: 'left',
                      padding: 4,
                      borderRadius: 10,
                      border: selected ? '2px solid var(--accent-gold)' : '2px solid transparent',
                      background: selected ? 'var(--accent-gold-dim)' : 'transparent',
                    }}
                  >
                    <div
                      style={{
                        aspectRatio: '2 / 3',
                        borderRadius: 8,
                        overflow: 'hidden',
                        background: 'var(--bg-surface)',
                        width: '100%',
                      }}
                    >
                      {m.posterUrl && (
                        <img src={m.posterUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      )}
                    </div>
                    <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                      {m.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FOOTER ACTIONS */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => (step > 0 ? setStep(step - 1) : onClose())}
          >
            {step > 0 ? (
              <>
                <ArrowLeft size={16} /> Back
              </>
            ) : (
              'Skip for now'
            )}
          </button>

          {step < steps.length - 1 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setStep(step + 1)}
            >
              Next <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleFinish}
              disabled={saving}
            >
              <Sparkles size={16} /> {saving ? 'Personalizing…' : 'Launch My Feed'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
