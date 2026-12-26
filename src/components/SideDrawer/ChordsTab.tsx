import { ChordSelector } from '../ChordSelector/ChordSelector';
import { NotationSelector } from '../NotationSelector/NotationSelector';
import { ScoreView } from '../ScoreView/ScoreView';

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
        <div className="overflow-x-auto rounded-lg bg-white/95 p-2">
          <ScoreView displayNotes={displayNotes.length > 0 ? displayNotes : undefined} />
        </div>
      </div>
    </div>
  );
}
