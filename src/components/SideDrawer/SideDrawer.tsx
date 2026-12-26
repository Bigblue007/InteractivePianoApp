import { useState } from 'react';
import { ChordsTab } from './ChordsTab';
import { DspStageTab } from './DspStageTab';
import { LibraryTab } from './LibraryTab';
import { PaletteEditorTab } from './PaletteEditorTab';

type DrawerTabId = 'library' | 'chords' | 'dsp' | 'palettes';

const DRAWER_TABS: readonly { id: DrawerTabId; label: string }[] = [
  { id: 'library', label: 'Knihovna' },
  { id: 'chords', label: 'Akordy' },
  { id: 'dsp', label: 'DSP & Scéna' },
  { id: 'palettes', label: 'Moje palety' },
];

interface SideDrawerProps {
  displayNotes: number[];
  onChordSelect: (chordName: string, midiNotes: number[]) => void;
  onChordClick: (chordName: string) => void;
  onChordStart: (
    chordName: string,
    index: number,
    sectionIndex: number,
    chordIndexInSection: number,
  ) => void;
  onChordStop: () => void;
  selectedChordIndex?: number;
  selectedSectionIndex?: number;
  selectedChordIndexInSection?: number;
}

export function SideDrawer({
  displayNotes,
  onChordSelect,
  onChordClick,
  onChordStart,
  onChordStop,
  selectedChordIndex,
  selectedSectionIndex,
  selectedChordIndexInSection,
}: SideDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTabId>('library');

  return (
    <aside className="z-30 flex w-80 flex-shrink-0 flex-col min-h-0 overflow-hidden border-l border-h-border bg-h-surface">
      <div
        className="flex flex-shrink-0 items-center gap-1 overflow-x-auto border-b border-h-border px-2 pt-2"
        role="tablist"
        aria-label="Sekce bočního panelu"
      >
        {DRAWER_TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap rounded-t-lg border-b-2 px-2.5 py-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                active
                  ? 'border-h-brand text-h-text'
                  : 'border-transparent text-h-muted hover:text-h-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {activeTab === 'library' && (
          <LibraryTab
            onChordClick={onChordClick}
            onChordStart={onChordStart}
            onChordStop={onChordStop}
            selectedChordIndex={selectedChordIndex}
            selectedSectionIndex={selectedSectionIndex}
            selectedChordIndexInSection={selectedChordIndexInSection}
          />
        )}
        {activeTab === 'chords' && (
          <ChordsTab displayNotes={displayNotes} onChordSelect={onChordSelect} />
        )}
        {activeTab === 'dsp' && <DspStageTab />}
        {activeTab === 'palettes' && <PaletteEditorTab />}
      </div>
    </aside>
  );
}
