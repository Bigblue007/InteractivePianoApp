import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePracticeStore } from '../../stores/usePracticeStore';
import { ChordsTab } from './ChordsTab';
import { LibraryTab } from './LibraryTab';
import { LiveMixTab } from './LiveMixTab';
import {
  getRecommendedDrawerTab,
  type DrawerTabId,
  type KeyboardOwnershipStatus,
} from './sideDrawerContext';

const DRAWER_TAB_IDS: readonly DrawerTabId[] = ['library', 'chords', 'live-mix'];

interface SideDrawerProps {
  activeTab: DrawerTabId;
  onTabChange: (tab: DrawerTabId) => void;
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
  activeTab,
  onTabChange,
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
  const { t } = useTranslation('drawer');
  const mode = usePracticeStore((state) => state.mode);
  const recommendedTab = getRecommendedDrawerTab(mode);

  const getTabLabel = (id: DrawerTabId): string => {
    if (id === 'library') return t('tabs.library');
    if (id === 'chords') return t('tabs.chords');
    return t('tabs.liveMix');
  };

  const ownershipBadgeLabel =
    keyboardOwnership.owner === 'score-cursor'
      ? t('ownership.scoreCursorBadge')
      : keyboardOwnership.owner === 'wait-mode'
        ? t('ownership.waitModeBadge')
        : keyboardOwnership.owner === 'playback'
          ? t('ownership.playbackBadge')
          : keyboardOwnership.owner === 'chord-hint'
            ? t('ownership.chordHintBadge')
            : null;

  const ownershipNoticeMessage =
    keyboardOwnership.owner === 'score-cursor'
      ? t('ownership.scoreCursorNotice')
      : keyboardOwnership.owner === 'wait-mode'
        ? t('ownership.waitModeNotice')
        : keyboardOwnership.owner === 'playback'
          ? t('ownership.playbackNotice')
          : null;

  return (
    <aside className="z-30 flex w-80 flex-shrink-0 flex-col min-h-0 overflow-hidden border-l border-h-border bg-h-surface">
      <div
        className="flex flex-shrink-0 items-center gap-1 overflow-x-auto border-b border-h-border px-2 pt-2"
        role="tablist"
        aria-label={t('tablistAria')}
      >
        {DRAWER_TAB_IDS.map((tabId) => {
          const active = tabId === activeTab;
          const isRecommended = tabId === recommendedTab;
          const label = getTabLabel(tabId);
          return (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={active}
              data-recommended={isRecommended ? 'true' : 'false'}
              title={
                isRecommended
                  ? t('recommendedTitle', { label })
                  : label
              }
              onClick={() => onTabChange(tabId)}
              className={`flex items-center gap-1 whitespace-nowrap rounded-t-lg border-b-2 px-2.5 py-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                active
                  ? 'border-h-brand text-h-text'
                  : 'border-transparent text-h-muted hover:text-h-text'
              }`}
            >
              <span>{label}</span>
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

      {keyboardOwnership.suppressesChordHints &&
        keyboardOwnership.hasNotice &&
        ownershipNoticeMessage && (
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
              {ownershipBadgeLabel && (
                <div className="font-semibold text-h-brand">
                  {t('ownership.bannerPrefix', { label: ownershipBadgeLabel })}
                </div>
              )}
              <p className="mt-0.5 text-h-muted">{ownershipNoticeMessage}</p>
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
        {activeTab === 'live-mix' && <LiveMixTab />}
      </div>
    </aside>
  );
}
