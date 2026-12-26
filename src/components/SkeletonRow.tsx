export function SkeletonHero() {
  return (
    <div
      style={{
        minHeight: 'clamp(460px, 68vh, 660px)',
        padding: 'calc(var(--nav-height) + 4rem) var(--gutter) 3rem',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        gap: '1rem',
      }}
      aria-label="Loading featured movie"
      role="status"
    >
      <div className="skeleton" style={{ width: 220, height: 26, borderRadius: 999 }} />
      <div className="skeleton" style={{ width: 'min(520px, 85%)', height: 56 }} />
      <div className="skeleton" style={{ width: 'min(480px, 90%)', height: 64 }} />
      <div style={{ display: 'flex', gap: '0.75rem', marginTop: 8 }}>
        <div className="skeleton" style={{ width: 170, height: 44, borderRadius: 999 }} />
        <div className="skeleton" style={{ width: 155, height: 44, borderRadius: 999 }} />
      </div>
    </div>
  );
}

export function SkeletonCarousel({ count = 7 }: { count?: number }) {
  return (
    <div className="section" aria-hidden="true">
      <div className="section-header">
        <div className="skeleton" style={{ width: 220, height: 26 }} />
      </div>
      <div className="carousel-track" style={{ overflow: 'hidden' }}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="carousel-slide" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="skeleton" style={{ aspectRatio: '2 / 3', width: '100%' }} />
            <div className="skeleton" style={{ width: '80%', height: 15 }} />
            <div className="skeleton" style={{ width: '48%', height: 12 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 12 }: { count?: number }) {
  return (
    <div className="movies-grid" aria-label="Loading movies" role="status">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="skeleton" style={{ aspectRatio: '2 / 3', width: '100%' }} />
          <div className="skeleton" style={{ width: '82%', height: 15 }} />
          <div className="skeleton" style={{ width: '52%', height: 12 }} />
        </div>
      ))}
    </div>
  );
}
