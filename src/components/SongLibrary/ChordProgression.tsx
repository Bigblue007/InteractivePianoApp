import type { SongSection } from '../../stores/useSongLibraryStore';

interface ChordProgressionProps {
  chords?: string[];
  sections?: SongSection[];
  onChordClick: (chordName: string) => void;
  onChordStart?: (
    chordName: string,
    index: number,
    sectionIndex: number,
    chordIndexInSection: number,
  ) => void;
  onChordStop?: () => void;
  selectedChordIndex?: number;
  selectedSectionIndex?: number;
  selectedChordIndexInSection?: number;
}

function getSectionTypeLabel(type: SongSection['type']): string {
  const labels: Record<SongSection['type'], string> = {
    verse: 'Sloka',
    chorus: 'Refrén',
    bridge: 'Bridge',
    intro: 'Intro',
    outro: 'Outro',
  };
  return labels[type];
}

export function ChordProgression({
  chords,
  sections,
  onChordClick,
  onChordStart,
  onChordStop,
  selectedChordIndex,
  selectedSectionIndex,
  selectedChordIndexInSection,
}: ChordProgressionProps) {
  const useSections = sections !== undefined && sections.length > 0;

  if (!useSections && (!chords || chords.length === 0)) {
    return (
      <div className="rounded-xl border border-h-border bg-h-elevated p-3 text-center text-h-muted">
        Žádné akordy
      </div>
    );
  }

  const handlePress = (
    chord: string,
    sectionIndex: number,
    chordIndexInSection: number,
    globalIndex: number,
  ) => {
    if (onChordStart) {
      onChordStart(chord, globalIndex, sectionIndex, chordIndexInSection);
    } else {
      onChordClick(chord);
    }
  };

  const handleRelease = () => {
    onChordStop?.();
  };

  if (useSections) {
    let globalChordIndex = 0;
    return (
      <div className="flex flex-col gap-3">
        {sections.map((section, sectionIndex) => (
          <div
            key={`${section.type}-${String(sectionIndex)}`}
            className="rounded-xl border border-h-border bg-h-elevated p-2.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-semibold text-h-text">
                {getSectionTypeLabel(section.type)}
              </span>
              {section.label && (
                <span className="truncate text-h-muted">{section.label}</span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {section.chords.map((chord, chordIndexInSection) => {
                const currentGlobalIndex = globalChordIndex;
                globalChordIndex += 1;
                const isSelected =
                  selectedSectionIndex === sectionIndex &&
                  selectedChordIndexInSection === chordIndexInSection;
                return (
                  <button
                    key={`${String(sectionIndex)}-${String(chordIndexInSection)}`}
                    type="button"
                    onPointerDown={(event) => {
                      event.preventDefault();
                      handlePress(
                        chord,
                        sectionIndex,
                        chordIndexInSection,
                        currentGlobalIndex,
                      );
                    }}
                    onPointerUp={handleRelease}
                    onPointerCancel={handleRelease}
                    onPointerLeave={handleRelease}
                    className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 transition-colors ${
                      isSelected
                        ? 'border-transparent bg-h-brand font-semibold text-h-bg'
                        : 'border-h-border bg-h-bg text-h-text hover:border-h-brand'
                    }`}
                  >
                    <span className="font-mono text-xs opacity-65">
                      {chordIndexInSection + 1}
                    </span>
                    <span className="font-semibold">{chord}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-1.5">
      {(chords ?? []).map((chord, index) => {
        const isSelected = selectedChordIndex === index;
        return (
          <button
            key={`${chord}-${String(index)}`}
            type="button"
            onPointerDown={(event) => {
              event.preventDefault();
              handlePress(chord, -1, index, index);
            }}
            onPointerUp={handleRelease}
            onPointerCancel={handleRelease}
            onPointerLeave={handleRelease}
            className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 transition-colors ${
              isSelected
                ? 'border-transparent bg-h-brand font-semibold text-h-bg'
                : 'border-h-border bg-h-bg text-h-text hover:border-h-brand'
            }`}
          >
            <span className="font-mono text-xs opacity-65">{index + 1}</span>
            <span className="font-semibold">{chord}</span>
          </button>
        );
      })}
    </div>
  );
}
