import { Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePracticeStore, type StageMode } from '../../stores/usePracticeStore';
import { ChordsTab } from './ChordsTab';
import { DspStageTab } from './DspStageTab';
import { LibraryTab } from './LibraryTab';
import { PaletteEditorTab } from './PaletteEditorTab';
import {
  getRecommendedDrawerTab,
  resolveDrawerTabForModeChange,
  type DrawerTabId,
  type KeyboardOwnershipStatus,
} from './sideDrawerContext';

const DRAWER_TABS: readonly { id: DrawerTabId; label: string }[] = [
  { id: 'library', label: 'Knihovna' },
  { id: 'chords', label: 'Akordy' },
  { id: 'dsp', label: 'DSP & Scéna' },
  { id: 'palettes', label: 'Moje palety' },
];

interface SideDrawerProps {
  displayNotes: number[];
  keyboardOwnership: KeyboardOwnershipStatus;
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
  keyboardOwnership,
  onChordSelect,
  onChordClick,
  onChordStart,
  onChordStop,
  selectedChordIndex,
  selectedSectionIndex,
  selectedChordIndexInSection,
}: SideDrawerProps) {
  const mode = usePracticeStore((state) => state.mode);
  const [activeTab, setActiveTab] = useState<DrawerTabId>(() =>
    getRecommendedDrawerTab(mode),
  );
  const previousModeRef = useRef<StageMode>(mode);

  useEffect(() => {
    if (previousModeRef.current !== mode) {
      previousModeRef.current = mode;
      setActiveTab((currentTab) => resolveDrawerTabForModeChange(currentTab, mode));
    }
  }, [mode]);

  const recommendedTab = getRecommendedDrawerTab(mode);

  return (
    <aside className="z-30 flex w-80 flex-shrink-0 flex-col min-h-0 overflow-hidden border-l border-h-border bg-h-surface">
      <div
        className="flex flex-shrink-0 items-center gap-1 overflow-x-auto border-b border-h-border px-2 pt-2"
        role="tablist"
        aria-label="Sekce bočního panelu"
      >
        {DRAWER_TABS.map((tab) => {
          const active = tab.id === activeTab;
          const isRecommended = tab.id === recommendedTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-recommended={isRecommended ? 'true' : 'false'}
              title={
                isRecommended
                  ? `${tab.label} (doporučeno pro aktuální režim)`
                  : tab.label
              }
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1 whitespace-nowrap rounded-t-lg border-b-2 px-2.5 py-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                active
                  ? 'border-h-brand text-h-text'
                  : 'border-transparent text-h-muted hover:text-h-text'
              }`}
            >
              <span>{tab.label}</span>
              {isRecommended && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-h-brand"
                />
              )}
            </button>
          );
        })}
      </div>

      {keyboardOwnership.suppressesChordHints && keyboardOwnership.noticeMessage && (
        <div
          role="status"
          data-testid="keyboard-owner-banner"
          data-keyboard-owner={keyboardOwnership.owner}
          className="mx-3 mt-3 flex flex-shrink-0 items-start gap-2 rounded-xl border border-h-border bg-h-elevated px-2.5 py-2 text-h-text"
        >
          <Info
            className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-h-brand"
            aria-hidden="true"
          />
          <div className="min-w-0 leading-snug">
            {keyboardOwnership.badgeLabel && (
              <div className="font-semibold text-h-brand">
                Klaviatura: {keyboardOwnership.badgeLabel}
              </div>
            )}
            <p className="mt-0.5 text-h-muted">{keyboardOwnership.noticeMessage}</p>
          </div>
        </div>
      )}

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
          <ChordsTab
            displayNotes={displayNotes}
            keyboardHintSuppressed={keyboardOwnership.suppressesChordHints}
            onChordSelect={onChordSelect}
          />
        )}
        {activeTab === 'dsp' && <DspStageTab />}
        {activeTab === 'palettes' && <PaletteEditorTab />}
      </div>
    </aside>
  );
}
