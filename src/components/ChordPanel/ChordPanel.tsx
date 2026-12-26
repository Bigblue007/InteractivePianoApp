import { usePianoStore } from '../../stores/usePianoStore';
import { useNotationStore } from '../../stores/useNotationStore';
import { ChordDetector } from '../../services/chord/ChordDetector';
import './ChordPanel.css';

export function ChordPanel() {
  const activeNotes = usePianoStore((state) => state.activeNotes);
  const standard = useNotationStore((state) => state.standard);

  void standard;
  const chordName = ChordDetector.detectChord(activeNotes);

  return (
    <div className="chord-panel">
      <h3>Detekovaný akord</h3>
      <div className="chord-name">
        {chordName || <span className="no-chord">—</span>}
      </div>
    </div>
  );
}


