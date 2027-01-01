import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { AudioLatencyStats } from '../../services/audio/ports/AudioEngine';
import type { InstalledSamplePack } from '../../services/sampleLibrary/schemas/samplePack.schema';
import type { StageRenderStats } from '../../services/visual/pianoSceneBridge';
import { useAudioStore } from '../../stores/useAudioStore';
import { useSampleLibraryStore } from '../../stores/useSampleLibraryStore';
import { useVisualStore } from '../../stores/useVisualStore';
import { logger, type LogEntry } from '../../utils/logger';

const LEVEL_FILTERS = ['all', 'debug', 'info', 'warn', 'error'] as const;
type LevelFilter = (typeof LEVEL_FILTERS)[number];

const LEVEL_BADGE_CLASSES: Record<LogEntry['level'], string> = {
  debug: 'bg-h-bg text-h-muted',
  info: 'bg-h-bg text-h-rh',
  warn: 'bg-h-bg text-h-wait',
  error: 'bg-h-bg text-h-danger',
};

interface StatusMessage {
  kind: 'success' | 'error';
  message: string;
}

function formatMs(value: number | null): string {
  return value === null ? 'n/a' : `${value.toFixed(2)} ms`;
}

function buildAudioLatencyMarkdown(
  stats: AudioLatencyStats | null,
  activePresetName: string,
): string {
  const lines: string[] = ['## Audio Latence & Zdraví', ''];
  if (!stats) {
    lines.push('- Stav: Audio engine ještě nebyl inicializován.');
    lines.push(`- Aktivní preset: ${activePresetName}`);
    lines.push('');
    return lines.join('\n');
  }

  lines.push(`- Backend: \`${stats.backend}\``);
  if (stats.driverName) {
    lines.push(`- Ovladač / zařízení: \`${stats.driverName}\``);
  }
  if (stats.shareMode) {
    lines.push(`- Režim sdílení: \`${stats.shareMode}\``);
  }
  if (stats.bufferFrames !== undefined && stats.bufferFrames !== null) {
    lines.push(`- Buffer: \`${String(stats.bufferFrames)} framů\``);
  }
  lines.push(`- Aktivní preset: ${activePresetName}`);
  lines.push(`- Sample rate: \`${String(stats.sampleRate)} Hz\``);
  lines.push(`- Base latency: \`${formatMs(stats.baseLatencyMs)}\``);
  lines.push(`- Output latency: \`${formatMs(stats.outputLatencyMs)}\``);
  lines.push(`- Odhadovaná celková latence: \`${formatMs(stats.totalEstimatedLatencyMs)}\``);
  lines.push(
    `- AudioPlaybackStats podporováno: \`${stats.playbackStatsSupported ? 'ano' : 'ne'}\``,
  );
  if (stats.playbackStatsSupported) {
    lines.push(`- Průměrná latence: \`${formatMs(stats.averageLatencyMs)}\``);
    lines.push(
      `- Min / Max latence: \`${formatMs(stats.minimumLatencyMs)} / ${formatMs(stats.maximumLatencyMs)}\``,
    );
    lines.push(`- Underruny: \`${String(stats.underrunCount ?? 0)}\``);
    lines.push(`- Doba měření: \`${(stats.totalDurationSec ?? 0).toFixed(1)} s\``);
  }
  lines.push(
    `- ADR-0001 trigger (napi-rs): **${stats.exceedsNativeTriggerThreshold ? 'PŘEKROČEN' : 'OK'}**`,
  );
  lines.push(`- Měřeno: \`${stats.measuredAt}\``);
  lines.push('');
  return lines.join('\n');
}

function buildGraphicsMarkdown(stats: StageRenderStats): string {
  return [
    '## Grafika & PixiJS v8',
    '',
    `- Renderer: \`${stats.rendererType}\``,
    `- FPS: \`${String(stats.fps)}\``,
    `- Frame time: \`${stats.frameTimeMs.toFixed(1)} ms\``,
    `- Aktivní částice: \`${String(stats.activeParticles)}\``,
    '',
  ].join('\n');
}

function buildSampleLibraryMarkdown(installedPacks: readonly InstalledSamplePack[]): string {
  const catalogCount = installedPacks.filter((pack) => pack.source === 'catalog').length;
  const localImportCount = installedPacks.filter((pack) => pack.source === 'local-import').length;
  return [
    '## Zvukové banky (Sample Library)',
    '',
    `- Celkem nainstalováno / importováno: \`${String(installedPacks.length)}\``,
    `- Z katalogu: \`${String(catalogCount)}\``,
    `- Lokální import: \`${String(localImportCount)}\``,
    '',
  ].join('\n');
}

export function DiagnosticsPanel() {
  const { t } = useTranslation(['modals', 'common']);
  const [entries, setEntries] = useState<readonly LogEntry[]>(() => logger.getEntries());
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const latencyStats = useAudioStore((state) => state.latencyStats);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const presets = useAudioStore((state) => state.presets);
  const installedPacks = useSampleLibraryStore((state) => state.installedPacks);
  const renderStats = useVisualStore((state) => state.renderStats);
  const activePresetName =
    presets.find((preset) => preset.id === activePresetId)?.name ?? activePresetId;
  const catalogCount = installedPacks.filter((pack) => pack.source === 'catalog').length;
  const localImportCount = installedPacks.filter((pack) => pack.source === 'local-import').length;

  useEffect(() => {
    audioRuntime.refreshLatencyStats();
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== undefined) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const showStatus = useCallback((kind: StatusMessage['kind'], message: string) => {
    setStatus({ kind, message });
    if (statusTimerRef.current !== undefined) {
      clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = setTimeout(() => {
      setStatus(null);
      statusTimerRef.current = undefined;
    }, 2500);
  }, []);

  const visibleEntries = useMemo(() => {
    if (levelFilter === 'all') {
      return entries;
    }
    return entries.filter((entry) => entry.level === levelFilter);
  }, [entries, levelFilter]);

  const handleRefreshLatency = useCallback(() => {
    audioRuntime.refreshLatencyStats();
    showStatus('success', t('modals:diagnostics.latencyRefreshed'));
  }, [showStatus, t]);

  const handleResetLatency = useCallback(() => {
    audioRuntime.resetLatencyStats();
    showStatus('success', t('modals:diagnostics.latencyReset'));
  }, [showStatus, t]);

  const handleCopy = useCallback(async () => {
    if (!navigator.clipboard) {
      showStatus('error', t('modals:diagnostics.clipboardUnavailable'));
      return;
    }
    try {
      const markdown = [
        buildAudioLatencyMarkdown(latencyStats, activePresetName),
        buildSampleLibraryMarkdown(installedPacks),
        buildGraphicsMarkdown(renderStats),
        logger.exportMarkdown(),
      ].join('\n');
      await navigator.clipboard.writeText(markdown);
      showStatus('success', t('modals:diagnostics.markdownCopied'));
    } catch {
      showStatus('error', t('modals:diagnostics.copyFailed'));
    }
  }, [activePresetName, installedPacks, latencyStats, renderStats, showStatus, t]);

  const handleClear = useCallback(() => {
    logger.clear();
    setEntries(logger.getEntries());
  }, []);

  return (
    <div className="space-y-4">
      <section aria-label={t('modals:diagnostics.graphicsAria')} className="space-y-2">
        <h4 className="font-semibold text-h-text">{t('modals:diagnostics.graphicsTitle')}</h4>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-h-border bg-h-elevated p-3">
            <div className="text-h-muted">{t('modals:diagnostics.renderer')}</div>
            <div className="mt-1 font-mono text-sm font-semibold uppercase text-h-text">
              {renderStats.rendererType}
            </div>
          </div>
          <div className="rounded-xl border border-h-border bg-h-elevated p-3">
            <div className="text-h-muted">{t('modals:diagnostics.fps')}</div>
            <div className="mt-1 font-mono text-sm font-semibold text-h-text">
              {renderStats.fps} FPS
            </div>
          </div>
          <div className="rounded-xl border border-h-border bg-h-elevated p-3">
            <div className="text-h-muted">{t('modals:diagnostics.frameTime')}</div>
            <div className="mt-1 font-mono text-sm font-semibold text-h-text">
              {renderStats.frameTimeMs.toFixed(1)} ms
            </div>
          </div>
          <div className="rounded-xl border border-h-border bg-h-elevated p-3">
            <div className="text-h-muted">{t('modals:diagnostics.particles')}</div>
            <div className="mt-1 font-mono text-sm font-semibold text-h-text">
              {renderStats.activeParticles}
            </div>
          </div>
          <div className="col-span-2 rounded-xl border border-h-border bg-h-elevated p-3 sm:col-span-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-h-muted">{t('modals:diagnostics.sampleLibraryTitle')}</div>
              <div className="font-mono text-h-muted">
                {t('modals:diagnostics.sampleLibraryCounts', {
                  catalog: catalogCount,
                  local: localImportCount,
                })}
              </div>
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-h-text">
              {t('modals:diagnostics.installedBanks', { count: installedPacks.length })}
            </div>
          </div>
        </div>
      </section>

      <section aria-label={t('modals:diagnostics.audioAria')} className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-h-text">{t('modals:diagnostics.audioTitle')}</h4>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRefreshLatency}
              className="h-7 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              {t('common:actions.refresh')}
            </button>
            <button
              type="button"
              onClick={handleResetLatency}
              disabled={latencyStats === null}
              className="h-7 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              {t('common:actions.reset')}
            </button>
          </div>
        </div>

        {!latencyStats ? (
          <p className="rounded-xl border border-h-border bg-h-elevated p-3 text-h-muted">
            {t('modals:diagnostics.audioNotInitialized', { preset: activePresetName })}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.backend')}</div>
              <div className="mt-1 truncate font-mono text-h-text">{latencyStats.backend}</div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.sampleRate')}</div>
              <div className="mt-1 font-mono text-h-text">{latencyStats.sampleRate} Hz</div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.baseOutput')}</div>
              <div className="mt-1 font-mono text-h-text">
                {formatMs(latencyStats.baseLatencyMs)} / {formatMs(latencyStats.outputLatencyMs)}
              </div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.estimatedLatency')}</div>
              <div className="mt-1 font-mono text-h-text">
                {formatMs(latencyStats.totalEstimatedLatencyMs)}
              </div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.preset')}</div>
              <div className="mt-1 truncate text-h-text">{activePresetName}</div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.playbackStatsAvg')}</div>
              <div className="mt-1 font-mono text-h-text">
                {latencyStats.playbackStatsSupported
                  ? formatMs(latencyStats.averageLatencyMs)
                  : t('modals:diagnostics.unsupported')}
              </div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.underruns')}</div>
              <div className="mt-1 font-mono text-h-text">
                {latencyStats.underrunCount === null ? 'n/a' : String(latencyStats.underrunCount)}
              </div>
            </div>
            <div className="rounded-xl border border-h-border bg-h-elevated p-3">
              <div className="text-h-muted">{t('modals:diagnostics.adrTrigger')}</div>
              <div className="mt-1">
                <span
                  className={`inline-block rounded-md border px-2 py-0.5 font-semibold ${
                    latencyStats.exceedsNativeTriggerThreshold
                      ? 'border-h-danger/40 bg-h-bg text-h-danger'
                      : 'border-h-success/40 bg-h-bg text-h-success'
                  }`}
                >
                  {latencyStats.exceedsNativeTriggerThreshold
                    ? t('modals:diagnostics.considerNapi')
                    : t('modals:diagnostics.ok')}
                </span>
              </div>
            </div>
            {latencyStats.backend === 'native-napi-rs' && (
              <>
                <div className="col-span-2 rounded-xl border border-h-border bg-h-elevated p-3">
                  <div className="text-h-muted">{t('modals:diagnostics.nativeDriver')}</div>
                  <div className="mt-1 truncate font-mono text-h-text">
                    {latencyStats.driverName ?? 'n/a'}
                  </div>
                </div>
                <div className="rounded-xl border border-h-border bg-h-elevated p-3">
                  <div className="text-h-muted">{t('modals:diagnostics.nativeBuffer')}</div>
                  <div className="mt-1 font-mono text-h-text">
                    {latencyStats.bufferFrames !== null && latencyStats.bufferFrames !== undefined
                      ? `${String(latencyStats.bufferFrames)} f · ${latencyStats.shareMode ?? ''}`
                      : 'n/a'}
                  </div>
                </div>
                <div className="rounded-xl border border-h-border bg-h-elevated p-3">
                  <div className="text-h-muted">{t('modals:diagnostics.nativeCpuVoices')}</div>
                  <div className="mt-1 font-mono text-h-text">
                    {`${(latencyStats.cpuLoadPercent ?? 0).toFixed(1)}% / ${String(latencyStats.activeVoices ?? 0)}`}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-h-border pt-3">
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label={t('modals:diagnostics.filterAria')}
        >
          {LEVEL_FILTERS.map((level) => {
            const active = levelFilter === level;
            return (
              <button
                key={level}
                type="button"
                aria-pressed={active}
                onClick={() => setLevelFilter(level)}
                className={`h-7 rounded-lg border px-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                  active
                    ? 'border-transparent bg-h-brand text-h-bg'
                    : 'border-h-border bg-h-elevated text-h-muted hover:text-h-text'
                }`}
              >
                {t(`modals:diagnostics.filters.${level}`)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-7 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            {t('modals:diagnostics.copyMarkdown')}
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={entries.length === 0}
            className="h-7 rounded-lg border border-h-danger/40 bg-h-danger/10 px-2.5 font-medium text-h-danger hover:bg-h-danger/20 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            {t('modals:diagnostics.clearLogs')}
          </button>
        </div>
      </div>

      {status && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 font-medium ${
            status.kind === 'success'
              ? 'border-h-success/40 bg-h-success/10 text-h-success'
              : 'border-h-danger/40 bg-h-danger/10 text-h-danger'
          }`}
        >
          {status.message}
        </div>
      )}

      <div className="space-y-1.5 font-mono">
        <p className="font-sans text-h-muted">
          {t('modals:diagnostics.bufferCount', {
            total: entries.length,
            visible: visibleEntries.length,
          })}
        </p>
        {visibleEntries.length === 0 ? (
          <p className="rounded-xl border border-h-border bg-h-elevated p-4 text-center font-sans text-h-muted">
            {entries.length === 0
              ? t('modals:diagnostics.noLogs')
              : t('modals:diagnostics.noLogsFiltered')}
          </p>
        ) : (
          visibleEntries.map((entry, index) => (
            <div
              key={`${entry.timestamp}-${String(index)}`}
              className="rounded-lg border border-h-border bg-h-elevated px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 font-semibold ${LEVEL_BADGE_CLASSES[entry.level]}`}
                >
                  {entry.level.toUpperCase()}
                </span>
                <span className="text-h-text">{entry.scope}</span>
                <time className="text-h-muted" dateTime={entry.timestamp}>
                  {entry.timestamp}
                </time>
              </div>
              <div className="mt-1 break-words text-h-text">{entry.message}</div>
              {entry.data && (
                <pre className="mt-1 overflow-x-auto rounded bg-h-bg p-2 text-h-muted">
                  {entry.data}
                </pre>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
