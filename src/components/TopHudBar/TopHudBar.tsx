import {
  Clock,
  Download,
  FileMusic,
  Moon,
  Music,
  PanelRight,
  Pause,
  Piano,
  Play,
  RotateCcw,
  Settings,
  Square,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { APP_VERSION_LABEL, APP_NAME } from '../../config/version';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { PracticeHandFilter } from '../../services/practice/schemas/noteSequence.schema';
import { useAudioStore } from '../../stores/useAudioStore';
import { usePianoStore } from '../../stores/usePianoStore';
import {
  usePracticeStore,
  type StageMode,
} from '../../stores/usePracticeStore';
import { useScoreViewerStore } from '../../stores/useScoreViewerStore';
import { useVisualStore } from '../../stores/useVisualStore';
import { InstrumentSelector } from '../InstrumentSelector/InstrumentSelector';
import { MIDIConnector } from '../MIDIConnector/MIDIConnector';

interface TopHudBarProps {
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onOpenSettings: () => void;
}

const MODE_IDS: readonly StageMode[] = ['free', 'practice', 'score'];
const HAND_IDS: readonly PracticeHandFilter[] = ['both', 'left', 'right'];

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function downloadMidiBytes(bytes: Uint8Array, fileName: string): void {
  const buffer = new Uint8Array(bytes).buffer;
  const blob = new Blob([buffer], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function TopHudBar({
  drawerOpen,
  onToggleDrawer,
  onOpenSettings,
}: TopHudBarProps) {
  const { t } = useTranslation('hud');
  const mode = usePracticeStore((state) => state.mode);
  const playbackStatus = usePracticeStore((state) => state.playbackStatus);
  const positionSec = usePracticeStore((state) => state.positionSec);
  const durationSec = usePracticeStore((state) => state.durationSec);
  const tempoMultiplier = usePracticeStore((state) => state.tempoMultiplier);
  const handFilter = usePracticeStore((state) => state.handFilter);
  const waitMode = usePracticeStore((state) => state.waitMode);
  const activeSequence = usePracticeStore((state) => state.activeSequence);
  const autoRecordInFreePlay = usePracticeStore((state) => state.autoRecordInFreePlay);
  const recordingStatus = usePracticeStore((state) => state.recordingStatus);
  const recordedEventCount = usePracticeStore((state) => state.recordedEventCount);
  const recordedDurationSec = usePracticeStore((state) => state.recordedDurationSec);

  const masterVolume = useAudioStore((state) => state.masterVolume);
  const muted = useAudioStore((state) => state.muted);
  const sustain = usePianoStore((state) => state.sustain);
  const themeMode = useVisualStore((state) => state.theme.mode);
  const showLiveScoreInFreePlay = useVisualStore(
    (state) => state.visualConfig.showLiveScoreInFreePlay,
  );
  const scoreDocument = useScoreViewerStore((state) => state.document);
  const scoreCursor = useScoreViewerStore((state) => state.cursor);
  const scoreFollowMode = useScoreViewerStore((state) => state.followMode);

  const isPlaying = playbackStatus === 'playing';
  const isRecording = recordingStatus === 'recording';
  const hasRecording = recordedEventCount > 0;
  const isEffectivelyMuted = muted || masterVolume === 0;
  const volumePct = Math.round(masterVolume * 100);
  const tempoPct = Math.round(tempoMultiplier * 100);
  const progressPct =
    durationSec > 0 ? Math.min(100, Math.max(0, (positionSec / durationSec) * 100)) : 0;

  const getModeLabel = (id: StageMode): string => {
    if (id === 'free') return t('modes.free');
    if (id === 'practice') return t('modes.practice');
    return t('modes.score');
  };

  const getHandLabel = (id: PracticeHandFilter): string => {
    if (id === 'both') return t('hands.both');
    if (id === 'left') return t('hands.left');
    return t('hands.right');
  };

  const handleModeChange = (nextMode: StageMode) => {
    audioRuntime.setStageMode(nextMode);
  };

  const handleExportMidi = () => {
    try {
      const bytes = audioRuntime.exportFreePlayMidi();
      downloadMidiBytes(bytes, 'harmonia-volna-hra.mid');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('recorder.exportError');
      usePracticeStore.getState().setLastError(message);
    }
  };

  const handleLoadRecording = () => {
    try {
      audioRuntime.loadRecordingIntoPractice(t('recorder.recordingTitle'));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('recorder.loadError');
      usePracticeStore.getState().setLastError(message);
    }
  };

  const handleTimelineClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (durationSec <= 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audioRuntime.seekPractice(ratio * durationSec);
  };

  return (
    <header className="z-20 flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-h-border bg-h-surface px-3 py-2 text-xs min-w-0">
      {/* Brand + stage mode switcher */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-h-brand text-h-bg">
          <Piano className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-semibold tracking-tight text-h-text">
            {APP_NAME}
          </div>
          <div className="truncate text-xs text-h-muted">{APP_VERSION_LABEL}</div>
        </div>
        <div
          className="ml-1 flex items-center rounded-lg border border-h-border bg-h-bg p-0.5"
          role="tablist"
          aria-label={t('modes.ariaLabel')}
        >
          {MODE_IDS.map((modeId) => {
            const active = modeId === mode;
            return (
              <button
                key={modeId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleModeChange(modeId)}
                className={`rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                  active
                    ? 'bg-h-elevated text-h-text'
                    : 'text-h-muted hover:text-h-text'
                }`}
              >
                {getModeLabel(modeId)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Center block: Free Play recorder vs. Transport */}
      <div className="flex flex-1 min-w-0 flex-wrap items-center justify-center gap-1.5">
        {mode === 'free' ? (
          <>
            <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 text-h-text">
              <input
                type="checkbox"
                checked={autoRecordInFreePlay}
                onChange={(event) =>
                  audioRuntime.setAutoRecordInFreePlay(event.target.checked)
                }
                className="h-3.5 w-3.5 accent-h-brand"
              />
              <span className="whitespace-nowrap">{t('recorder.autoRec')}</span>
            </label>

            <button
              type="button"
              onClick={() =>
                isRecording
                  ? audioRuntime.stopFreePlayRecording()
                  : audioRuntime.startFreePlayRecording()
              }
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                isRecording
                  ? 'border-h-danger bg-h-danger/15 text-h-danger'
                  : 'border-h-border bg-h-elevated text-h-text hover:border-h-brand'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isRecording ? 'animate-pulse bg-h-danger' : 'bg-h-muted'
                }`}
              />
              <span>{isRecording ? t('recorder.stop') : t('recorder.rec')}</span>
            </button>

            <span className="hidden sm:inline-flex h-8 items-center rounded-lg border border-h-border bg-h-bg px-2.5 font-mono tabular-nums text-h-muted">
              {t('recorder.eventsCounter', {
                count: recordedEventCount,
                time: formatTime(recordedDurationSec),
              })}
            </span>

            <button
              type="button"
              onClick={handleLoadRecording}
              disabled={!hasRecording}
              title={t('recorder.playRecordingTitle')}
              className="flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text transition-colors hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('recorder.playRecording')}</span>
            </button>

            <button
              type="button"
              onClick={handleExportMidi}
              disabled={!hasRecording}
              title={t('recorder.exportMidiTitle')}
              className="flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text transition-colors hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>.mid</span>
            </button>

            <button
              type="button"
              data-testid="free-play-score-toggle"
              aria-pressed={showLiveScoreInFreePlay}
              onClick={() =>
                useVisualStore.getState().updateVisualConfig({
                  showLiveScoreInFreePlay: !showLiveScoreInFreePlay,
                })
              }
              title={
                showLiveScoreInFreePlay
                  ? t('recorder.scoreToggleHideTitle')
                  : t('recorder.scoreToggleShowTitle')
              }
              className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                showLiveScoreInFreePlay
                  ? 'border-transparent bg-h-brand font-semibold text-h-bg'
                  : 'border-h-border bg-h-elevated text-h-text hover:border-h-brand'
              }`}
            >
              <Music className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('recorder.scoreToggle')}</span>
            </button>
          </>
        ) : mode === 'score' ? (
          <div className="flex h-8 min-w-0 max-w-[420px] items-center gap-2 rounded-lg border border-h-border bg-h-bg px-3">
            <FileMusic className="h-3.5 w-3.5 flex-shrink-0 text-h-brand" aria-hidden="true" />
            <span className="truncate font-medium text-h-text">
              {scoreDocument ? scoreDocument.title : t('scoreSummary.empty')}
            </span>
            {scoreDocument && scoreCursor && (
              <span className="flex-shrink-0 font-mono tabular-nums text-h-muted">
                {t('scoreSummary.measure', { measure: scoreCursor.measureIndex + 1 })}
              </span>
            )}
            {scoreFollowMode && (
              <span className="hidden sm:inline-flex flex-shrink-0 rounded bg-h-brand/15 px-1.5 py-0.5 font-semibold text-h-brand">
                {t('scoreSummary.follow')}
              </span>
            )}
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => audioRuntime.seekPractice(0)}
              disabled={!activeSequence}
              title={t('transport.restartTitle')}
              aria-label={t('transport.restart')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-h-text hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() =>
                isPlaying ? audioRuntime.pausePractice() : audioRuntime.playPractice()
              }
              disabled={!activeSequence}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-h-brand px-3 font-semibold text-h-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isPlaying ? t('transport.pause') : t('transport.play')}</span>
            </button>

            <button
              type="button"
              onClick={() => audioRuntime.stopPractice()}
              disabled={!activeSequence}
              title={t('transport.stop')}
              aria-label={t('transport.stop')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-h-text hover:border-h-brand disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            </button>

            <div className="hidden sm:flex min-w-[120px] max-w-[200px] flex-1 items-center gap-2 ml-1">
              <span className="w-9 text-right font-mono tabular-nums text-h-muted">
                {formatTime(positionSec)}
              </span>
              <div
                onClick={handleTimelineClick}
                role="progressbar"
                aria-label={t('transport.progressAria')}
                aria-valuemin={0}
                aria-valuemax={Math.round(durationSec)}
                aria-valuenow={Math.round(positionSec)}
                className="relative h-2 flex-1 cursor-pointer overflow-hidden rounded-full border border-h-border bg-h-bg"
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-h-brand"
                  style={{ width: `${String(progressPct)}%` }}
                />
              </div>
              <span className="w-9 font-mono tabular-nums text-h-muted">
                {formatTime(durationSec)}
              </span>
            </div>

            <label className="hidden md:flex h-8 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2">
              <span className="text-h-muted">{t('transport.tempo')}</span>
              <input
                type="range"
                min={50}
                max={150}
                step={5}
                value={tempoPct}
                onChange={(event) =>
                  audioRuntime.setTempoMultiplier(Number(event.target.value) / 100)
                }
                className="w-14 accent-h-brand"
              />
              <span className="w-9 text-right font-mono tabular-nums text-h-text">
                {tempoPct}%
              </span>
            </label>

            <button
              type="button"
              data-testid="wait-mode-toggle"
              aria-pressed={waitMode}
              onClick={() => audioRuntime.setWaitMode(!waitMode)}
              className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                waitMode
                  ? 'border-transparent bg-h-wait font-semibold text-h-bg'
                  : 'border-h-border bg-h-elevated text-h-text hover:border-h-brand'
              }`}
              title={t('transport.waitModeTitle')}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">{t('transport.waitMode')}</span>
              <span className="xl:hidden">{t('transport.waitModeShort')}</span>
            </button>

            <div
              className="hidden lg:flex items-center rounded-lg border border-h-border bg-h-bg p-0.5"
              role="group"
              aria-label={t('hands.ariaLabel')}
            >
              {HAND_IDS.map((handId) => {
                const active = handId === handFilter;
                return (
                  <button
                    key={handId}
                    type="button"
                    onClick={() => audioRuntime.setHandFilter(handId)}
                    className={`rounded-md px-2 py-1 font-medium transition-colors ${
                      active
                        ? 'bg-h-elevated text-h-text'
                        : 'text-h-muted hover:text-h-text'
                    }`}
                  >
                    {getHandLabel(handId)}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Right block: Instrument, Mute, MIDI, pedal, theme, actions */}
      <div className="flex items-center gap-1.5 min-w-0">
        <InstrumentSelector />
        <button
          type="button"
          data-testid="master-mute-toggle"
          aria-pressed={isEffectivelyMuted}
          aria-label={
            isEffectivelyMuted
              ? t('right.unmuteAria')
              : t('right.muteAria', { percent: volumePct })
          }
          title={
            isEffectivelyMuted
              ? t('right.unmuteTitle')
              : t('right.muteTitle', { percent: volumePct })
          }
          onClick={() => audioRuntime.toggleMute()}
          className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
            isEffectivelyMuted
              ? 'border-transparent bg-h-danger font-semibold text-h-bg'
              : 'border-h-border bg-h-elevated text-h-text hover:border-h-brand'
          }`}
        >
          {isEffectivelyMuted ? (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <MIDIConnector />

        <span
          title={t('right.sustainTitle')}
          className={`hidden xl:inline-flex h-8 items-center rounded-lg border px-2 font-mono text-xs transition-colors ${
            sustain
              ? 'border-transparent bg-h-brand font-semibold text-h-bg'
              : 'border-h-border bg-h-elevated text-h-muted'
          }`}
        >
          64
        </span>

        <button
          type="button"
          onClick={() => useVisualStore.getState().toggleThemeMode()}
          title={t('right.themeToggleTitle')}
          className="flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-elevated px-2.5 text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          {themeMode === 'dark' ? (
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">
            {themeMode === 'dark' ? t('right.themeToLight') : t('right.themeToDark')}
          </span>
        </button>

        <button
          type="button"
          data-testid="open-settings-button"
          onClick={onOpenSettings}
          title={t('right.settingsTitle')}
          aria-label={t('right.settingsAria')}
          className="flex h-8 items-center gap-1.5 rounded-lg bg-h-brand px-2.5 font-semibold text-h-bg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('right.settings')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleDrawer}
          title={drawerOpen ? t('right.panelHideTitle') : t('right.panelShowTitle')}
          aria-pressed={drawerOpen}
          className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
            drawerOpen
              ? 'border-h-brand bg-h-elevated text-h-text'
              : 'border-h-border bg-h-elevated text-h-muted hover:text-h-text'
          }`}
        >
          <PanelRight className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('right.panel')}</span>
        </button>
      </div>
    </header>
  );
}
