import { useEffect, useRef } from 'react';
import { LiveGrandStaffRenderer } from '../../services/score/LiveGrandStaffRenderer';
import type { GrandStaffOptions } from '../../services/score/schemas/notation.schema';
import { useNotationStore } from '../../stores/useNotationStore';
import { usePianoStore } from '../../stores/usePianoStore';
import { useVisualStore } from '../../stores/useVisualStore';

interface ScoreViewProps {
  displayNotes?: number[];
  options?: Partial<GrandStaffOptions>;
}

export function ScoreView({ displayNotes, options }: ScoreViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<LiveGrandStaffRenderer | null>(null);
  const activeNotes = usePianoStore((state) => state.activeNotes);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const themeMode = useVisualStore((state) => state.theme.mode);

  const resolvedTheme = options?.theme ?? themeMode;
  const resolvedAccidentalPreference =
    options?.accidentalPreference ?? accidentalPreference;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const renderer = new LiveGrandStaffRenderer(container);
    rendererRef.current = renderer;

    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) {
      return;
    }

    const notesArray =
      activeNotes.size > 0
        ? Array.from(activeNotes)
        : displayNotes && displayNotes.length > 0
          ? displayNotes
          : [];

    renderer.renderNotes(notesArray, {
      ...options,
      theme: resolvedTheme,
      accidentalPreference: resolvedAccidentalPreference,
    });
  }, [activeNotes, displayNotes, options, resolvedTheme, resolvedAccidentalPreference]);

  return (
    <div className="w-full min-w-0 overflow-hidden">
      <div ref={containerRef} className="w-full min-w-0" />
    </div>
  );
}
