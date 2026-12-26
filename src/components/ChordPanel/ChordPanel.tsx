import { usePianoStore } from '../../stores/usePianoStore';
import { useNotationStore } from '../../stores/useNotationStore';
import { ChordDetector } from '../../services/chord/ChordDetector';

export function ChordPanel() {
  const activeNotes = usePianoStore((state) => state.activeNotes);
  const standard = useNotationStore((state) => state.standard);

  void standard;
  const chordName = ChordDetector.detectChord(activeNotes);

  return (
    <div className="flex flex-col">
      <span className="text-xs leading-none text-h-muted">Akord</span>
      <div className="mt-1 text-base font-semibold leading-none tracking-tight text-h-brand">
        {chordName ?? '—'}
      </div>
    </div>
  );
}
