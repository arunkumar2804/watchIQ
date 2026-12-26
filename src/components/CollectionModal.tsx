import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FolderPlus, X } from 'lucide-react';
import type { MovieSummary } from '../types';
import { useDialogLightDismiss } from '../utils/dialog';

const ACCENT_COLORS = ['#E8B95B', '#5DD8FF', '#FB7185', '#34D399', '#A78BFA', '#F97316'];

interface CollectionModalProps {
  open: boolean;
  seedMovie?: MovieSummary | null;
  onClose: () => void;
  onCreate: (name: string, description: string, accentColor: string, seedMovie?: MovieSummary | null) => Promise<void>;
}

export function CollectionModal({ open, seedMovie, onClose, onCreate }: CollectionModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(ACCENT_COLORS[0]);
  const [saving, setSaving] = useState(false);

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setName('');
      setDescription('');
      setColor(ACCENT_COLORS[0]);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreate(name.trim(), description.trim(), color, seedMovie);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="wq-dialog wq-dialog-narrow"
      closedby="any"
      aria-labelledby="collection-modal-title"
    >
      <form className="modal-pad" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 id="collection-modal-title" style={{ fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderPlus size={19} color="var(--accent-gold-bright)" /> New Collection
          </h1>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {seedMovie && (
          <p style={{ fontSize: '0.84rem', color: 'var(--accent-iq)' }}>
            Will automatically add &ldquo;{seedMovie.title}&rdquo; to this collection.
          </p>
        )}

        <div>
          <label htmlFor="col-name" className="field-label">Collection Name</label>
          <input
            id="col-name"
            type="text"
            className="wq-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Rainy Sunday Classics"
            required
          />
        </div>

        <div>
          <label htmlFor="col-desc" className="field-label">Description (optional)</label>
          <textarea
            id="col-desc"
            className="wq-textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What vibe ties these movies together?"
          />
        </div>

        <div>
          <span className="field-label">Accent Color</span>
          <div style={{ display: 'flex', gap: '0.55rem' }}>
            {ACCENT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Select accent color ${c}`}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: c,
                  border: color === c ? '3px solid #fff' : '2px solid transparent',
                }}
              />
            ))}
          </div>
        </div>

        <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>
          {saving ? 'Creating…' : 'Create Collection'}
        </button>
      </form>
    </dialog>
  );
}
