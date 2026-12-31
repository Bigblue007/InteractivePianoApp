import { Suspense, lazy } from 'react';
import { ChordSelector } from '../ChordSelector/ChordSelector';
import { NotationSelector } from '../NotationSelector/NotationSelector';

const ScoreView = lazy(() =>
  import('../ScoreView/ScoreView').then((module) => ({
    default: module.ScoreView,
  })),
);

interface ChordsTabProps {
  displayNotes: number[];
  onChordSelect: (chordName: string, midiNotes: number[]) => void;
}

export function ChordsTab({ displayNotes, onChordSelect }: ChordsTabProps) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-h-border bg-h-elevated p-3">
        <NotationSelector />
      </div>

      <div className="rounded-xl border border-h-border bg-h-elevated p-3">
        <ChordSelector onChordSelect={onChordSelect} />
      </div>

      <div className="rounded-xl border border-h-border bg-h-elevated p-3 space-y-2">
        <div className="font-semibold text-h-text">Notová osnova</div>
        <div className="w-full min-w-0 overflow-hidden rounded-lg border border-h-border bg-h-surface p-1.5">
          <Suspense
            fallback={
              <div
                role="status"
                className="flex h-[230px] w-full items-center justify-center text-h-muted"
              >
                Načítání notové osnovy…
              </div>
            }
          >
            <ScoreView displayNotes={displayNotes.length > 0 ? displayNotes : undefined} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
