import { useNotationStore } from '../../../stores/useNotationStore';
import { midiToNoteName } from '../../../utils/notes';
import { NotationSelector } from '../../NotationSelector/NotationSelector';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function NotationSection() {
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const normalizeChordName = useNotationStore((state) => state.normalizeChordName);

  const previewChords = ['CM', 'FM', 'GM', 'Am'].map((chord) => normalizeChordName(chord));
  const previewNotes = [61, 63].map((midi) => midiToNoteName(midi, accidentalPreference));

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">Notace & Hudební teorie</h3>
        <p className="mt-0.5 text-h-muted">
          Globální formátování akordů a posuvek napříč celou aplikací.
        </p>
      </div>

      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <NotationSelector />

        <div className="rounded-lg border border-h-border bg-h-bg px-3 py-2 text-h-muted">
          Živý náhled:{' '}
          <strong className="font-mono text-h-text">
            {[...previewChords, ...previewNotes].join(' · ')}
          </strong>
        </div>
      </div>

      <PlannedFeatureCard
        title="Harmonie & Auto Voice Leading"
        issueTag="Plánováno · #56"
        description="Výchozí preference hlasového vedení a živého Chord Trailu budou doplněny v modulu Harmonie."
      >
        <label className="flex items-center justify-between gap-2">
          <span className="text-h-muted">Preferovat minimální skok basu v progresích</span>
          <input
            type="checkbox"
            disabled
            defaultChecked
            className="h-4 w-4 cursor-not-allowed accent-h-brand"
          />
        </label>
      </PlannedFeatureCard>
    </div>
  );
}
