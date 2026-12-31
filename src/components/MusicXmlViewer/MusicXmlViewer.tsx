import { useCallback, useEffect, useRef, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n } from '../../locales';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileMusic,
  FolderOpen,
  Footprints,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import {
  MAX_SCORE_ZOOM,
  MIN_SCORE_ZOOM,
  OsmdScoreService,
  type ScoreFileInput,
} from '../../services/score/OsmdScoreService';
import type { ScoreCursorSnapshot } from '../../services/score/schemas/notation.schema';
import { useNotationStore } from '../../stores/useNotationStore';
import { useScoreViewerStore } from '../../stores/useScoreViewerStore';
import { logger } from '../../utils/logger';
import { midiToNoteName } from '../../utils/notes';

const DEMO_SCORE_URL = './scores/demo-prelude-c.musicxml';
const DEMO_SCORE_FILE_NAME = 'demo-prelude-c.musicxml';
const ZOOM_STEP = 0.1;

let lastLoadedScoreInput: ScoreFileInput | null = null;

function readTextViaXhr(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'text';
    xhr.onload = () => {
      if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) {
        resolve(xhr.responseText);
        return;
      }
      reject(new Error(`Ukázkovou partituru se nepodařilo načíst (HTTP ${String(xhr.status)})`));
    };
    xhr.onerror = () => {
      reject(new Error('Ukázkovou partituru se nepodařilo načíst ze souboru aplikace'));
    };
    xhr.send();
  });
}

async function fetchDemoScoreXml(): Promise<string> {
  try {
    const response = await fetch(DEMO_SCORE_URL);
    if (!response.ok) {
      throw new Error(
        `Ukázkovou partituru se nepodařilo načíst (${String(response.status)} ${response.statusText})`,
      );
    }
    const text = await response.text();
    if (text.trim().length === 0) {
      throw new Error('Ukázková partitura je prázdná');
    }
    return text;
  } catch (fetchError) {
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      const text = await readTextViaXhr(DEMO_SCORE_URL);
      if (text.trim().length === 0) {
        throw new Error('Ukázková partitura je prázdná');
      }
      return text;
    }
    throw fetchError;
  }
}

function syncCursorToKeyboard(cursor: ScoreCursorSnapshot, cursorVisible: boolean): void {
  const highlights =
    cursorVisible && !cursor.isEndReached ? cursor.notesUnderCursor : [];
  audioRuntime.syncScoreCursorHighlights(highlights);
}

export function MusicXmlViewer() {
  const { t } = useTranslation(['music', 'common']);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const serviceRef = useRef<OsmdScoreService | null>(null);
  const mountedRef = useRef(true);

  const scoreDocument = useScoreViewerStore((state) => state.document);
  const status = useScoreViewerStore((state) => state.status);
  const error = useScoreViewerStore((state) => state.error);
  const zoom = useScoreViewerStore((state) => state.zoom);
  const cursorVisible = useScoreViewerStore((state) => state.cursorVisible);
  const followMode = useScoreViewerStore((state) => state.followMode);
  const cursor = useScoreViewerStore((state) => state.cursor);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const initialState = useScoreViewerStore.getState();
    const savedStepIndex = initialState.cursor?.stepIndex ?? 0;
    const service = new OsmdScoreService(container, {
      initialZoom: initialState.zoom,
      cursorVisible: initialState.cursorVisible,
      followMode: initialState.followMode,
    });
    serviceRef.current = service;

    const unregisterStepHandler = audioRuntime.registerScoreStepHandler((midi) => {
      const activeService = serviceRef.current;
      if (!activeService || activeService !== service) {
        return;
      }
      const result = activeService.handleUserNoteOn(midi);
      if (result.advanced) {
        const store = useScoreViewerStore.getState();
        store.setCursor(result.cursor);
        syncCursorToKeyboard(result.cursor, store.cursorVisible);
      }
    });

    if (lastLoadedScoreInput !== null) {
      const inputToRestore = lastLoadedScoreInput;
      useScoreViewerStore.getState().setLoading();
      void service
        .loadFile(inputToRestore)
        .then((result) => {
          if (!mountedRef.current || serviceRef.current !== service) {
            return;
          }
          let restoredCursor = result.cursor;
          for (let step = 0; step < savedStepIndex; step += 1) {
            if (restoredCursor.isEndReached) {
              break;
            }
            restoredCursor = service.next();
          }
          const latestStore = useScoreViewerStore.getState();
          latestStore.setLoaded(result.document, restoredCursor);
          syncCursorToKeyboard(restoredCursor, latestStore.cursorVisible);
          if (restoredCursor.stepIndex === 0 && scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = 0;
          }
        })
        .catch((restoreError: unknown) => {
          if (!mountedRef.current || serviceRef.current !== service) {
            return;
          }
          lastLoadedScoreInput = null;
          const message =
            restoreError instanceof Error
              ? restoreError.message
              : i18n.t('music:scoreViewer.restoreError');
          logger.error('MusicXmlViewer', message, restoreError);
          useScoreViewerStore.getState().setError(message);
          audioRuntime.syncScoreCursorHighlights([]);
        });
    } else if (initialState.status !== 'idle') {
      useScoreViewerStore.getState().reset();
    }

    return () => {
      mountedRef.current = false;
      unregisterStepHandler();
      audioRuntime.syncScoreCursorHighlights([]);
      if (serviceRef.current === service) {
        serviceRef.current = null;
      }
      service.dispose();
    };
  }, []);

  const loadIntoService = useCallback(async (input: File | ScoreFileInput) => {
    const service = serviceRef.current;
    if (!service) {
      return;
    }

    const store = useScoreViewerStore.getState();
    store.setLoading();

    try {
      const result = await service.loadFile(input);
      if (!mountedRef.current || serviceRef.current !== service) {
        return;
      }
      lastLoadedScoreInput =
        'content' in input
          ? input
          : { name: input.name, size: input.size, content: input };
      const latestStore = useScoreViewerStore.getState();
      latestStore.setLoaded(result.document, result.cursor);
      syncCursorToKeyboard(result.cursor, latestStore.cursorVisible);
      if (result.cursor.stepIndex === 0 && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    } catch (loadError) {
      if (!mountedRef.current || serviceRef.current !== service) {
        return;
      }
      const message =
        loadError instanceof Error
          ? loadError.message
          : i18n.t('music:scoreViewer.loadError');
      logger.error('MusicXmlViewer', message, loadError);
      useScoreViewerStore.getState().setError(message);
      audioRuntime.syncScoreCursorHighlights([]);
    }
  }, []);

  const handleLoadDemo = useCallback(async () => {
    const service = serviceRef.current;
    if (!service) {
      return;
    }
    useScoreViewerStore.getState().setLoading();
    try {
      const xmlText = await fetchDemoScoreXml();
      if (!mountedRef.current || serviceRef.current !== service) {
        return;
      }
      const size = new Blob([xmlText]).size;
      await loadIntoService({
        name: DEMO_SCORE_FILE_NAME,
        size,
        content: xmlText,
      });
    } catch (demoError) {
      if (!mountedRef.current || serviceRef.current !== service) {
        return;
      }
      const message =
        demoError instanceof Error
          ? demoError.message
          : i18n.t('music:scoreViewer.demoLoadError');
      logger.error('MusicXmlViewer', message, demoError);
      useScoreViewerStore.getState().setError(message);
    }
  }, [loadIntoService]);

  const handleOpenFileClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      void loadIntoService(file);
    },
    [loadIntoService],
  );

  const handleCursorReset = useCallback(() => {
    const service = serviceRef.current;
    if (!service || status !== 'ready') {
      return;
    }
    const snapshot = service.reset();
    const store = useScoreViewerStore.getState();
    store.setCursor(snapshot);
    syncCursorToKeyboard(snapshot, store.cursorVisible);
  }, [status]);

  const handleCursorPrev = useCallback(() => {
    const service = serviceRef.current;
    if (!service || status !== 'ready') {
      return;
    }
    const snapshot = service.previous();
    const store = useScoreViewerStore.getState();
    store.setCursor(snapshot);
    syncCursorToKeyboard(snapshot, store.cursorVisible);
  }, [status]);

  const handleCursorNext = useCallback(() => {
    const service = serviceRef.current;
    if (!service || status !== 'ready') {
      return;
    }
    const snapshot = service.next();
    const store = useScoreViewerStore.getState();
    store.setCursor(snapshot);
    syncCursorToKeyboard(snapshot, store.cursorVisible);
  }, [status]);

  const handleToggleCursorVisible = useCallback(() => {
    const service = serviceRef.current;
    if (!service) {
      return;
    }
    const store = useScoreViewerStore.getState();
    const nextVisible = !store.cursorVisible;
    service.setCursorVisible(nextVisible);
    store.setCursorVisible(nextVisible);
    if (store.cursor) {
      syncCursorToKeyboard(store.cursor, nextVisible);
    } else if (!nextVisible) {
      audioRuntime.syncScoreCursorHighlights([]);
    }
  }, []);

  const handleZoomChange = useCallback((delta: number) => {
    const service = serviceRef.current;
    if (!service) {
      return;
    }
    const store = useScoreViewerStore.getState();
    const nextZoom = Math.round((store.zoom + delta) * 10) / 10;
    const applied = service.setZoom(nextZoom);
    store.setZoom(applied);
  }, []);

  const handleToggleFollowMode = useCallback(() => {
    const service = serviceRef.current;
    if (!service) {
      return;
    }
    const store = useScoreViewerStore.getState();
    const nextFollow = !store.followMode;
    service.setFollowMode(nextFollow);
    store.setFollowMode(nextFollow);
  }, []);

  const isReady = status === 'ready';
  const zoomPercent = Math.round(zoom * 100);
  const canZoomOut = zoom > MIN_SCORE_ZOOM + 0.001;
  const canZoomIn = zoom < MAX_SCORE_ZOOM - 0.001;
  const targetNotesLabel =
    cursor && !cursor.isEndReached
      ? cursor.notesUnderCursor.length > 0
        ? cursor.notesUnderCursor
            .map((midi) => midiToNoteName(midi, accidentalPreference))
            .join(', ')
        : t('music:scoreViewer.rest')
      : t('music:scoreViewer.endOfScore');

  return (
    <section
      aria-label={t('music:scoreViewer.ariaLabel')}
      className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden bg-h-bg"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".musicxml,.xml,.mxl"
        onChange={handleFileChange}
        className="hidden"
        aria-label={t('music:scoreViewer.fileInputAria')}
      />

      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b border-h-border bg-h-surface px-3 py-2 text-xs min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleOpenFileClick}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('music:scoreViewer.openFile')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLoadDemo()}
            disabled={status === 'loading'}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text transition-colors hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <FileMusic className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('music:scoreViewer.demoShort')}</span>
          </button>

          <div className="mx-0.5 hidden h-5 w-px bg-h-border sm:block" />

          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={t('music:scoreViewer.cursorTransportAria')}
          >
            <button
              type="button"
              onClick={handleCursorReset}
              disabled={!isReady}
              title={t('music:scoreViewer.resetCursorTitle')}
              aria-label={t('music:scoreViewer.resetCursorAria')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-h-text transition-colors hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleCursorPrev}
              disabled={!isReady || !cursor || cursor.stepIndex === 0}
              title={t('music:scoreViewer.prevTitle')}
              aria-label={t('music:scoreViewer.prev')}
              className="flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-elevated px-2 font-medium text-h-text transition-colors hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">{t('music:scoreViewer.prev')}</span>
            </button>
            <button
              type="button"
              onClick={handleCursorNext}
              disabled={!isReady || !cursor || cursor.isEndReached}
              title={t('music:scoreViewer.nextTitle')}
              aria-label={t('music:scoreViewer.next')}
              className="flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-elevated px-2 font-medium text-h-text transition-colors hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <span className="hidden md:inline">{t('music:scoreViewer.next')}</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleToggleCursorVisible}
              disabled={!isReady}
              aria-pressed={cursorVisible}
              title={
                cursorVisible
                  ? t('music:scoreViewer.hideCursor')
                  : t('music:scoreViewer.showCursor')
              }
              className={`flex h-8 items-center gap-1 rounded-lg border px-2 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand ${
                cursorVisible
                  ? 'border-h-border bg-h-elevated text-h-text hover:border-h-brand'
                  : 'border-h-brand bg-h-elevated text-h-brand'
              }`}
            >
              {cursorVisible ? (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">
                {cursorVisible
                  ? t('music:scoreViewer.hideCursor')
                  : t('music:scoreViewer.showCursor')}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isReady && scoreDocument && cursor && (
            <div className="hidden xl:flex items-center gap-2 rounded-lg border border-h-border bg-h-bg px-2.5 py-1.5 min-w-0 max-w-[340px]">
              <span className="truncate font-medium text-h-text">
                {scoreDocument.title}
              </span>
              <span className="flex-shrink-0 text-h-muted">·</span>
              <span className="flex-shrink-0 font-mono tabular-nums text-h-muted">
                {t('music:scoreViewer.measure', { measure: cursor.measureIndex + 1 })}
              </span>
              <span className="flex-shrink-0 text-h-muted">·</span>
              <span className="truncate font-mono text-h-brand">
                {targetNotesLabel}
              </span>
            </div>
          )}

          <div
            className="flex items-center gap-1 rounded-lg border border-h-border bg-h-bg p-0.5"
            role="group"
            aria-label={t('music:scoreViewer.zoomAria')}
          >
            <button
              type="button"
              onClick={() => handleZoomChange(-ZOOM_STEP)}
              disabled={!canZoomOut}
              aria-label={t('music:scoreViewer.zoomOutAria')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-h-text transition-colors hover:bg-h-elevated disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="w-11 text-center font-mono tabular-nums text-h-text">
              {zoomPercent} %
            </span>
            <button
              type="button"
              onClick={() => handleZoomChange(ZOOM_STEP)}
              disabled={!canZoomIn}
              aria-label={t('music:scoreViewer.zoomInAria')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-h-text transition-colors hover:bg-h-elevated disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleFollowMode}
            aria-pressed={followMode}
            title={t('music:scoreViewer.followTitle')}
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
              followMode
                ? 'border-transparent bg-h-brand font-semibold text-h-bg'
                : 'border-h-border bg-h-elevated text-h-text hover:border-h-brand'
            }`}
          >
            <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('music:scoreViewer.follow')}</span>
          </button>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        role="region"
        aria-label={t('music:scoreViewer.regionAria')}
        tabIndex={0}
        className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-white text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-h-brand"
      >
        {error && (
          <div
            role="alert"
            className="sticky top-2 z-10 mx-4 mt-2 flex items-center justify-between gap-3 rounded-xl border border-h-danger/60 bg-h-surface px-3 py-2 text-h-danger shadow-lg"
          >
            <span className="min-w-0 break-words">{error}</span>
            <button
              type="button"
              onClick={() => useScoreViewerStore.getState().setError(null)}
              aria-label={t('common:actions.closeError')}
              className="flex-shrink-0 font-semibold hover:underline"
            >
              ×
            </button>
          </div>
        )}

        <div ref={containerRef} className="w-full min-w-0 px-4 pt-6 pb-6 sm:px-6" />

        {status === 'loading' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-h-bg/85 text-sm font-medium text-h-text backdrop-blur-xs">
            {t('music:scoreViewer.loading')}
          </div>
        )}

        {status === 'idle' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-h-bg/95 p-6 text-h-text">
            <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-h-border bg-h-surface p-6 text-center shadow-xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-h-brand/15 text-h-brand">
                <FileMusic className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-h-text">
                  {t('music:scoreViewer.emptyTitle')}
                </h2>
                <p className="text-xs leading-relaxed text-h-muted">
                  {t('music:scoreViewer.emptyDescriptionPrefix')}{' '}
                  <span className="font-mono">.musicxml</span>,{' '}
                  <span className="font-mono">.xml</span>{' '}
                  {t('music:scoreViewer.emptyDescriptionMid')}{' '}
                  <span className="font-mono">.mxl</span>{' '}
                  {t('music:scoreViewer.emptyDescriptionSuffix')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleLoadDemo()}
                  className="flex h-9 items-center gap-1.5 rounded-lg bg-h-brand px-4 font-semibold text-h-bg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  <FileMusic className="h-4 w-4" aria-hidden="true" />
                  <span>{t('music:scoreViewer.demoFull')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenFileClick}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-3.5 font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  <span>{t('music:scoreViewer.openFile')}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
