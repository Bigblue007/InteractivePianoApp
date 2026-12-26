import { useEffect, useRef } from 'react';
import { usePianoStore } from '../../stores/usePianoStore';
import { ScoreRenderer } from '../../services/score/ScoreRenderer';

interface ScoreViewProps {
  displayNotes?: number[];
}

export function ScoreView({ displayNotes }: ScoreViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<ScoreRenderer | null>(null);
  const activeNotes = usePianoStore((state) => state.activeNotes);

  useEffect(() => {
    if (containerRef.current && !rendererRef.current) {
      rendererRef.current = new ScoreRenderer();
      rendererRef.current.init('score-container');
    }
  }, []);

  useEffect(() => {
    if (rendererRef.current) {
      const notesArray =
        displayNotes && displayNotes.length > 0
          ? displayNotes
          : Array.from(activeNotes);
      rendererRef.current.renderNotes(notesArray);
    }
  }, [activeNotes, displayNotes]);

  return (
    <div className="w-full overflow-x-auto">
      <div id="score-container" ref={containerRef} />
    </div>
  );
}
