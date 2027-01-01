import { Suspense, lazy, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ChordPanel } from './components/ChordPanel/ChordPanel';
import { PianoStage } from './components/PianoStage/PianoStage';
import { LiveScoreDock } from './components/ScoreView/LiveScoreDock';
import { SideDrawer } from './components/SideDrawer/SideDrawer';
import {
  getRecommendedDrawerTab,
  resolveDrawerTabForModeChange,
  resolveEffectiveChordHighlightNotes,
  resolveKeyboardHighlightOwner,
  type DrawerTabId,
} from './components/SideDrawer/sideDrawerContext';
import { TopHudBar } from './components/TopHudBar/TopHudBar';
import { WelcomeDialog } from './components/WelcomeDialog/WelcomeDialog';

const MusicXmlViewer = lazy(() =>
  import('./components/MusicXmlViewer/MusicXmlViewer').then((module) => ({
    default: module.MusicXmlViewer,
  })),
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal/SettingsModal').then((module) => ({
    default: module.SettingsModal,
  })),
);
const InstrumentBrowserModal = lazy(() =>
  import('./components/InstrumentBrowser/InstrumentBrowserModal').then((module) => ({
    default: module.InstrumentBrowserModal,
  })),
);
import { audioRuntime } from './services/audio/AudioRuntime';
import { chordToMidiNotes } from './services/chord/ChordDetector';
import {
  stageFocusGuard,
  type QwertyBlockState,
} from './services/input/stageFocusGuard';
import { useAppSettingsStore } from './stores/useAppSettingsStore';
import { useAudioStore } from './stores/useAudioStore';
import { useNotationStore } from './stores/useNotationStore';
import { usePracticeStore, type StageMode } from './stores/usePracticeStore';
import { useSampleLibraryStore } from './stores/useSampleLibraryStore';
import { useScoreViewerStore } from './stores/useScoreViewerStore';
import { useSongLibraryStore } from './stores/useSongLibraryStore';
import { useVisualStore } from './stores/useVisualStore';
import { logger } from './utils/logger';
import { midiToNoteName } from './utils/notes';

function App() {
  const { t } = useTranslation(['hud', 'common']);
  const libraryHeldNotesRef = useRef<number[]>([]);
  const libraryChordSessionRef = useRef(0);
  const [chordHintNotes, setChordHintNotes] = useState<number[]>([]);
  const [libraryPreviewNotes, setLibraryPreviewNotes] = useState<number[]>([]);
  const [selectedChordIndex, setSelectedChordIndex] = useState<number | undefined>(undefined);
  const [selectedSectionIndex, setSelectedSectionIndex] = useState<number | undefined>(undefined);
  const [selectedChordIndexInSection, setSelectedChordIndexInSection] = useState<
    number | undefined
  >(undefined);
  const [showWelcomeDialog, setShowWelcomeDialog] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const settingsOpen = useAppSettingsStore((state) => state.isOpen);
  const instrumentBrowserOpen = useAppSettingsStore(
    (state) => state.instrumentBrowserOpen,
  );

  const audioInitialized = useAudioStore((state) => state.initialized);
  const mode = usePracticeStore((state) => state.mode);
  const [activeDrawerTab, setActiveDrawerTab] = useState<DrawerTabId>(() =>
    getRecommendedDrawerTab(mode),
  );
  const previousModeRef = useRef<StageMode>(mode);
  const playbackStatus = usePracticeStore((state) => state.playbackStatus);
  const activeSequence = usePracticeStore((state) => state.activeSequence);
  const isWaiting = usePracticeStore((state) => state.isWaiting);
  const waitTargetNotes = usePracticeStore((state) => state.waitTargetNotes);
  const recordingStatus = usePracticeStore((state) => state.recordingStatus);
  const qwertyEnabled = usePracticeStore((state) => state.qwertyConfig.enabled);
  const qwertyBaseOctave = usePracticeStore((state) => state.qwertyConfig.baseOctave);
  const qwertyOctaveOffset = usePracticeStore((state) => state.qwertyOctaveOffset);
  const lastPracticeError = usePracticeStore((state) => state.lastError);
  const renderStats = useVisualStore((state) => state.renderStats);
  const showLiveScoreInFreePlay = useVisualStore(
    (state) => state.visualConfig.showLiveScoreInFreePlay,
  );
  const selectedSongId = useSongLibraryStore((state) => state.selectedSongId);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const scoreDocumentTitle = useScoreViewerStore((state) => state.document?.title);
  const [qwertyBlockState, setQwertyBlockState] = useState<QwertyBlockState>(() =>
    stageFocusGuard.getBlockState(),
  );

  useEffect(() => {
    audioRuntime.attachQwertyInput();
    const detachFocusGuard = stageFocusGuard.attach({
      onQwertyBlocked: () => {
        audioRuntime.releaseQwertyNotes();
      },
    });
    const unsubscribeFocusGuard = stageFocusGuard.subscribe((nextState) => {
      setQwertyBlockState(nextState);
    });
    setQwertyBlockState(stageFocusGuard.getBlockState());
    void useSampleLibraryStore.getState().initialize();
    void audioRuntime.initializeMidi({ silent: true });
    return () => {
      unsubscribeFocusGuard();
      detachFocusGuard();
      audioRuntime.detachQwertyInput();
    };
  }, []);

  useEffect(() => {
    if (previousModeRef.current !== mode) {
      previousModeRef.current = mode;
      setActiveDrawerTab((currentTab) => resolveDrawerTabForModeChange(currentTab, mode));
    }
  }, [mode]);

  const baseKeyboardOwnership = resolveKeyboardHighlightOwner({
    mode,
    playbackStatus,
    isWaiting,
    hasChordSelection: false,
  });

  const effectiveChordNotes = useMemo(
    () =>
      resolveEffectiveChordHighlightNotes({
        drawerOpen,
        activeDrawerTab,
        suppressesChordHints: baseKeyboardOwnership.suppressesChordHints,
        chordHintNotes,
        libraryPreviewNotes,
      }),
    [
      drawerOpen,
      activeDrawerTab,
      baseKeyboardOwnership.suppressesChordHints,
      chordHintNotes,
      libraryPreviewNotes,
    ],
  );

  const displayNotes = useMemo(() => [...effectiveChordNotes], [effectiveChordNotes]);

  useEffect(() => {
    if (mode !== 'score') {
      audioRuntime.getSceneBridge().setHighlightedNotes(effectiveChordNotes);
    }
  }, [mode, effectiveChordNotes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        if (showWelcomeDialog) {
          return;
        }
        event.preventDefault();
        const settingsStore = useAppSettingsStore.getState();
        if (settingsStore.isOpen) {
          settingsStore.closeSettings();
        } else {
          settingsStore.openSettings();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        if (showWelcomeDialog) {
          return;
        }
        event.preventDefault();
        const settingsStore = useAppSettingsStore.getState();
        if (settingsStore.instrumentBrowserOpen) {
          settingsStore.closeInstrumentBrowser();
        } else {
          settingsStore.openInstrumentBrowser();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showWelcomeDialog]);

  const handleChordSelect = useCallback((_chordName: string, midiNotes: number[]) => {
    setChordHintNotes(midiNotes);
    if (midiNotes.length > 0) {
      setSelectedChordIndex(undefined);
    }
  }, []);

  const clearLibraryPreview = useCallback(() => {
    setLibraryPreviewNotes([]);
    setSelectedChordIndex(undefined);
    setSelectedSectionIndex(undefined);
    setSelectedChordIndexInSection(undefined);
  }, []);

  const releaseLibraryChordNotes = useCallback(() => {
    const heldNotes = libraryHeldNotesRef.current;
    if (heldNotes.length === 0) {
      return;
    }
    libraryHeldNotesRef.current = [];
    for (const midi of heldNotes) {
      audioRuntime.handleUserNoteOff(midi);
    }
  }, []);

  const handleLibraryChordStart = useCallback(
    async (
      chordName: string,
      globalIndex: number,
      sectionIndex: number,
      chordIndexInSection: number,
    ) => {
      const midiNotes = chordToMidiNotes(chordName, 4);
      if (midiNotes.length === 0) {
        logger.warn('App', `Nepodařilo se konvertovat akord ${chordName} na MIDI noty`);
        return;
      }

      releaseLibraryChordNotes();
      const sessionId = libraryChordSessionRef.current + 1;
      libraryChordSessionRef.current = sessionId;

      setLibraryPreviewNotes(midiNotes);
      setSelectedChordIndex(globalIndex);
      setSelectedSectionIndex(sectionIndex >= 0 ? sectionIndex : undefined);
      setSelectedChordIndexInSection(chordIndexInSection);

      if (!audioInitialized) {
        const initialized = await audioRuntime.initializeAudio();
        if (!initialized) {
          logger.warn('App', 'Nepodařilo se automaticky inicializovat audio');
          return;
        }
      }

      if (libraryChordSessionRef.current !== sessionId) {
        return;
      }

      libraryHeldNotesRef.current = [...midiNotes];
      for (const midi of midiNotes) {
        audioRuntime.handleUserNoteOn(midi, 110);
      }
    },
    [audioInitialized, releaseLibraryChordNotes],
  );

  const handleLibraryChordStop = useCallback(() => {
    libraryChordSessionRef.current += 1;
    releaseLibraryChordNotes();
    clearLibraryPreview();
  }, [releaseLibraryChordNotes, clearLibraryPreview]);

  useEffect(() => {
    const handleWindowBlur = () => {
      handleLibraryChordStop();
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [handleLibraryChordStop]);

  const handleLibraryChordClick = useCallback(
    (chordName: string) => {
      void handleLibraryChordStart(chordName, 0, -1, 0);
    },
    [handleLibraryChordStart],
  );

  useEffect(() => {
    if (!audioInitialized) {
      setShowWelcomeDialog(true);
    } else {
      setShowWelcomeDialog(false);
    }
  }, [audioInitialized]);

  useEffect(() => {
    if (!selectedSongId) {
      setSelectedChordIndex(undefined);
      setSelectedSectionIndex(undefined);
      setSelectedChordIndexInSection(undefined);
    }
  }, [selectedSongId]);

  const qwertyLowMidi = (qwertyBaseOctave + qwertyOctaveOffset) * 12 + 12;
  const qwertyHighMidi = Math.min(127, qwertyLowMidi + 23);
  const qwertyLabel = `${midiToNoteName(Math.max(0, qwertyLowMidi))}–${midiToNoteName(qwertyHighMidi)}`;

  const qwertyStatus: 'active' | 'paused' | 'disabled' = !qwertyEnabled
    ? 'disabled'
    : qwertyBlockState.blocked
      ? 'paused'
      : 'active';

  const qwertyPauseReasonLabel =
    qwertyBlockState.reason === 'modal'
      ? t('hud:stage.qwertyReasonModal')
      : qwertyBlockState.reason === 'menu'
        ? t('hud:stage.qwertyReasonMenu')
        : qwertyBlockState.reason === 'text-input'
          ? t('hud:stage.qwertyReasonTextInput')
          : undefined;

  const stageTitle =
    mode === 'free'
      ? t('hud:modes.free')
      : mode === 'score'
        ? scoreDocumentTitle ?? t('hud:stage.scoreViewerFallback')
        : activeSequence?.title ?? t('hud:stage.practiceEmpty');

  const isScoreMode = mode === 'score';
  const keyboardOwnership = resolveKeyboardHighlightOwner({
    mode,
    playbackStatus,
    isWaiting,
    hasChordSelection: effectiveChordNotes.length > 0,
  });

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-h-bg text-xs text-h-text select-none">
      <TopHudBar
        drawerOpen={drawerOpen}
        onToggleDrawer={() => setDrawerOpen((prev) => !prev)}
        onOpenSettings={() => useAppSettingsStore.getState().openSettings()}
      />

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <main className="relative z-0 flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
          {isScoreMode ? (
            <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
              <Suspense
                fallback={
                  <div
                    role="status"
                    className="flex flex-1 items-center justify-center bg-h-bg text-h-muted"
                  >
                    {t('common:loading.scoreViewer')}
                  </div>
                }
              >
                <MusicXmlViewer />
              </Suspense>
            </div>
          ) : (
            <>
              {/* Plovoucí horní HUD odznaky nad PixiJS scénou */}
              <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <div className="flex items-center gap-3 rounded-xl border border-h-border bg-h-surface/90 px-3 py-2 shadow-lg backdrop-blur-md min-w-0">
                    <ChordPanel />
                    <div className="h-7 w-px bg-h-border" />
                    <div className="min-w-0">
                      <div className="text-xs leading-none text-h-muted">
                        {t('hud:stage.modeSongLabel')}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 font-medium leading-none text-h-text">
                        <span className="truncate max-w-[200px]">{stageTitle}</span>
                        {mode === 'free' && recordingStatus === 'recording' && (
                          <span className="h-2 w-2 flex-shrink-0 animate-pulse rounded-full bg-h-danger" />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="hidden sm:flex items-center gap-2.5 rounded-xl border border-h-border bg-h-surface/90 px-2.5 py-2 backdrop-blur-md">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-h-lh" />
                      {t('hud:hands.legendLeft')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-h-rh" />
                      {t('hud:hands.legendRight')}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-testid="qwerty-status-badge"
                    data-qwerty-state={qwertyStatus}
                    onClick={() => useAppSettingsStore.getState().openSettings('midi-input')}
                    title={
                      qwertyStatus === 'paused'
                        ? t('hud:stage.qwertyPaused', {
                            reason: qwertyPauseReasonLabel ?? t('hud:stage.qwertyReasonFallback'),
                          })
                        : qwertyStatus === 'disabled'
                          ? t('hud:stage.qwertyDisabled')
                          : t('hud:stage.qwertyActive', { range: qwertyLabel })
                    }
                    className={`pointer-events-auto hidden md:flex items-center gap-1.5 rounded-xl border bg-h-surface/90 px-2.5 py-2 backdrop-blur-md transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand ${
                      qwertyStatus === 'paused'
                        ? 'border-h-wait/60 text-h-wait'
                        : 'border-h-border text-h-muted'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        qwertyStatus === 'active'
                          ? 'bg-h-success'
                          : qwertyStatus === 'paused'
                            ? 'bg-h-wait'
                            : 'bg-h-muted'
                      }`}
                    />
                    {qwertyStatus === 'active' && (
                      <>
                        QWERTY:{' '}
                        <span className="font-mono font-semibold text-h-text">{qwertyLabel}</span>
                      </>
                    )}
                    {qwertyStatus === 'paused' && (
                      <span className="font-semibold">{t('hud:stage.qwertyPausedLabel')}</span>
                    )}
                    {qwertyStatus === 'disabled' && (
                      <span>{t('hud:stage.qwertyDisabledLabel')}</span>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="hidden md:flex items-center gap-1.5 rounded-xl border border-h-border bg-h-surface/90 px-2.5 py-1.5 font-mono backdrop-blur-md">
                    <span className="h-2 w-2 rounded-full bg-h-success" />
                    <span>{renderStats.fps} FPS</span>
                    <span className="uppercase text-h-muted">· {renderStats.rendererType}</span>
                  </div>
                </div>
              </div>

              {/* Volitelná živá VexFlow 5 osnova ve Volné hře */}
              {mode === 'free' && showLiveScoreInFreePlay && (
                <LiveScoreDock
                  displayNotes={displayNotes}
                  onClose={() =>
                    useVisualStore
                      .getState()
                      .updateVisualConfig({ showLiveScoreInFreePlay: false })
                  }
                />
              )}

              {/* Wait Mode banner */}
              {isWaiting && waitTargetNotes.length > 0 && (
                <div className="absolute top-20 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-h-wait/60 bg-h-surface/95 px-4 py-2 shadow-xl backdrop-blur-md">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-h-wait" />
                  <span className="font-semibold text-h-wait">
                    {t('hud:stage.waitModePrefix')}
                  </span>
                  <span className="font-mono text-h-text">
                    {waitTargetNotes
                      .map((midi) => midiToNoteName(midi, accidentalPreference))
                      .join(', ')}
                  </span>
                </div>
              )}

              {/* Chyba cvičení / exportu */}
              {lastPracticeError && (
                <div
                  role="alert"
                  className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-h-danger/60 bg-h-surface px-3 py-2 text-h-danger shadow-xl"
                >
                  <span>{lastPracticeError}</span>
                  <button
                    type="button"
                    onClick={() => usePracticeStore.getState().setLastError(null)}
                    className="font-semibold hover:underline"
                  >
                    ×
                  </button>
                </div>
              )}
            </>
          )}

          <div
            className={
              isScoreMode
                ? 'h-[172px] flex-shrink-0 border-t border-h-border overflow-hidden'
                : 'flex-1 min-h-0 overflow-hidden'
            }
          >
            <PianoStage />
          </div>
        </main>

        {drawerOpen && (
          <SideDrawer
            activeTab={activeDrawerTab}
            onTabChange={setActiveDrawerTab}
            displayNotes={displayNotes}
            keyboardOwnership={keyboardOwnership}
            onChordSelect={handleChordSelect}
            onChordClick={handleLibraryChordClick}
            onChordStart={(chord, globalIdx, secIdx, chordIdx) => {
              void handleLibraryChordStart(chord, globalIdx, secIdx, chordIdx);
            }}
            onChordStop={handleLibraryChordStop}
            selectedChordIndex={selectedChordIndex}
            selectedSectionIndex={selectedSectionIndex}
            selectedChordIndexInSection={selectedChordIndexInSection}
          />
        )}
      </div>

      {showWelcomeDialog && (
        <WelcomeDialog onClose={() => setShowWelcomeDialog(false)} />
      )}

      {settingsOpen && (
        <Suspense
          fallback={
            <div
              role="status"
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            >
              <div className="rounded-2xl border border-h-border bg-h-surface px-6 py-4 text-h-text shadow-2xl">
                {t('common:loading.settings')}
              </div>
            </div>
          }
        >
          <SettingsModal />
        </Suspense>
      )}

      {instrumentBrowserOpen && (
        <Suspense
          fallback={
            <div
              role="status"
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            >
              <div className="rounded-2xl border border-h-border bg-h-surface px-6 py-4 text-h-text shadow-2xl">
                {t('common:loading.settings')}
              </div>
            </div>
          }
        >
          <InstrumentBrowserModal />
        </Suspense>
      )}
    </div>
  );
}

export default App;
