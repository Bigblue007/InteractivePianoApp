import type { PlaybackStatus } from '../../services/practice/playbackEngine';
import type { StageMode } from '../../stores/usePracticeStore';

export type DrawerTabId = 'library' | 'chords' | 'dsp' | 'palettes';

export type KeyboardHighlightOwner =
  | 'score-cursor'
  | 'wait-mode'
  | 'playback'
  | 'chord-hint'
  | 'free-play';

export interface KeyboardOwnershipInput {
  readonly mode: StageMode;
  readonly playbackStatus: PlaybackStatus;
  readonly isWaiting: boolean;
  readonly hasChordSelection: boolean;
}

export interface KeyboardOwnershipStatus {
  readonly owner: KeyboardHighlightOwner;
  readonly suppressesChordHints: boolean;
  readonly badgeLabel: string | null;
  readonly noticeMessage: string | null;
}

const GLOBAL_TOOL_TABS: ReadonlySet<DrawerTabId> = new Set(['dsp', 'palettes']);

export function getRecommendedDrawerTab(mode: StageMode): DrawerTabId {
  switch (mode) {
    case 'free':
      return 'chords';
    case 'practice':
      return 'library';
    case 'score':
      return 'dsp';
  }
}

export function resolveDrawerTabForModeChange(
  currentTab: DrawerTabId,
  nextMode: StageMode,
): DrawerTabId {
  if (GLOBAL_TOOL_TABS.has(currentTab)) {
    return currentTab;
  }
  return getRecommendedDrawerTab(nextMode);
}

export interface EffectiveChordHighlightInput {
  readonly drawerOpen: boolean;
  readonly activeDrawerTab: DrawerTabId;
  readonly suppressesChordHints: boolean;
  readonly chordHintNotes: readonly number[];
  readonly libraryPreviewNotes: readonly number[];
}

export function resolveEffectiveChordHighlightNotes(
  input: EffectiveChordHighlightInput,
): readonly number[] {
  if (input.suppressesChordHints) {
    return [];
  }
  if (input.libraryPreviewNotes.length > 0) {
    return input.libraryPreviewNotes;
  }
  if (
    input.drawerOpen &&
    input.activeDrawerTab === 'chords' &&
    input.chordHintNotes.length > 0
  ) {
    return input.chordHintNotes;
  }
  return [];
}

export function resolveKeyboardHighlightOwner(
  input: KeyboardOwnershipInput,
): KeyboardOwnershipStatus {
  if (input.mode === 'score') {
    return {
      owner: 'score-cursor',
      suppressesChordHints: true,
      badgeLabel: 'Kurzor not',
      noticeMessage:
        'Klaviaturu řídí kurzor v režimu Noty. Statické zvýraznění akordů je pozastaveno; tlačítko Přehrát akord stále zní i svítí.',
    };
  }

  if (input.mode === 'practice' && input.isWaiting) {
    return {
      owner: 'wait-mode',
      suppressesChordHints: true,
      badgeLabel: 'Wait Mode',
      noticeMessage:
        'Klaviaturu řídí Wait Mode — čeká se na stisk požadovaných kláves skladby.',
    };
  }

  if (input.mode === 'practice' && input.playbackStatus === 'playing') {
    return {
      owner: 'playback',
      suppressesChordHints: true,
      badgeLabel: 'Přehrávání',
      noticeMessage:
        'Klaviaturu řídí aktivní přehrávání skladby. Statická nápověda akordů je dočasně potlačena.',
    };
  }

  if (input.hasChordSelection) {
    return {
      owner: 'chord-hint',
      suppressesChordHints: false,
      badgeLabel: 'Nápověda akordu',
      noticeMessage: null,
    };
  }

  return {
    owner: 'free-play',
    suppressesChordHints: false,
    badgeLabel: null,
    noticeMessage: null,
  };
}
