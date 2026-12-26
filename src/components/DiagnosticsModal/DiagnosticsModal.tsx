import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { AudioLatencyStats } from '../../services/audio/ports/AudioEngine';
import { useAudioStore } from '../../stores/useAudioStore';
import { logger, type LogEntry } from '../../utils/logger';
import './DiagnosticsModal.css';

const LEVEL_FILTERS = ['all', 'debug', 'info', 'warn', 'error'] as const;
type LevelFilter = (typeof LEVEL_FILTERS)[number];

const FILTER_LABELS: Record<LevelFilter, string> = {
  all: 'Vše',
  debug: 'Debug',
  info: 'Info',
  warn: 'Warn',
  error: 'Error',
};

interface DiagnosticsModalProps {
  onClose: () => void;
}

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

export function DiagnosticsModal({ onClose }: DiagnosticsModalProps) {
  const [entries, setEntries] = useState<readonly LogEntry[]>(() => logger.getEntries());
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const latencyStats = useAudioStore((state) => state.latencyStats);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const presets = useAudioStore((state) => state.presets);
  const activePresetName =
    presets.find((preset) => preset.id === activePresetId)?.name ?? activePresetId;

  useEffect(() => {
    audioRuntime.refreshLatencyStats();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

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
    showStatus('success', 'Statistiky audio latence obnoveny');
  }, [showStatus]);

  const handleResetLatency = useCallback(() => {
    audioRuntime.resetLatencyStats();
    showStatus('success', 'Statistiky audio latence resetovány');
  }, [showStatus]);

  const handleCopy = useCallback(async () => {
    if (!navigator.clipboard) {
      showStatus('error', 'Schránka není v tomto prostředí dostupná');
      return;
    }
    try {
      const markdown = [
        buildAudioLatencyMarkdown(latencyStats, activePresetName),
        logger.exportMarkdown(),
      ].join('\n');
      await navigator.clipboard.writeText(markdown);
      showStatus('success', 'Markdown zkopírován do schránky');
    } catch {
      showStatus('error', 'Kopírování do schránky selhalo');
    }
  }, [activePresetName, latencyStats, showStatus]);

  const handleClear = useCallback(() => {
    logger.clear();
    setEntries(logger.getEntries());
  }, []);

  return (
    <div className="diagnostics-modal-overlay" onClick={onClose}>
      <div
        className="diagnostics-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="diagnostics-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="diagnostics-modal-header">
          <div className="diagnostics-header-meta">
            <h2 id="diagnostics-modal-title">Diagnostika & Audio Zdraví</h2>
            <p className="diagnostics-modal-summary">
              Záznamy v bufferu: {entries.length} (zobrazeno {visibleEntries.length})
            </p>
          </div>
          <button
            type="button"
            className="diagnostics-modal-close"
            onClick={onClose}
            aria-label="Zavřít diagnostiku"
            autoFocus
          >
            ×
          </button>
        </header>

        <section className="diagnostics-audio-section" aria-label="Audio Latence a Zdraví">
          <div className="diagnostics-audio-header">
            <h3 className="diagnostics-audio-title">Audio Latence & Zdraví</h3>
            <div className="diagnostics-actions">
              <button
                type="button"
                className="diagnostics-action-btn"
                onClick={handleRefreshLatency}
              >
                Obnovit
              </button>
              <button
                type="button"
                className="diagnostics-action-btn"
                onClick={handleResetLatency}
                disabled={latencyStats === null}
              >
                Reset
              </button>
            </div>
          </div>

          {!latencyStats ? (
            <p className="diagnostics-audio-empty">
              Audio engine zatím nebyl inicializován. Aktivní preset: {activePresetName}.
            </p>
          ) : (
            <div className="diagnostics-audio-grid">
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">Backend</span>
                <span className="diagnostics-metric-value">{latencyStats.backend}</span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">Preset</span>
                <span className="diagnostics-metric-value">{activePresetName}</span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">Sample Rate</span>
                <span className="diagnostics-metric-value">{latencyStats.sampleRate} Hz</span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">Base / Output</span>
                <span className="diagnostics-metric-value">
                  {formatMs(latencyStats.baseLatencyMs)} / {formatMs(latencyStats.outputLatencyMs)}
                </span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">Odhadovaná latence</span>
                <span className="diagnostics-metric-value">
                  {formatMs(latencyStats.totalEstimatedLatencyMs)}
                </span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">PlaybackStats avg</span>
                <span className="diagnostics-metric-value">
                  {latencyStats.playbackStatsSupported
                    ? formatMs(latencyStats.averageLatencyMs)
                    : 'nepodporováno'}
                </span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">Underruny</span>
                <span className="diagnostics-metric-value">
                  {latencyStats.underrunCount === null ? 'n/a' : String(latencyStats.underrunCount)}
                </span>
              </div>
              <div className="diagnostics-audio-metric">
                <span className="diagnostics-metric-label">ADR-0001 trigger (napi-rs)</span>
                <span
                  className={`diagnostics-trigger-badge ${
                    latencyStats.exceedsNativeTriggerThreshold ? 'warn' : 'ok'
                  }`}
                >
                  {latencyStats.exceedsNativeTriggerThreshold
                    ? 'PŘEKROČEN — zvážit napi-rs'
                    : 'OK'}
                </span>
              </div>
            </div>
          )}
        </section>

        <div className="diagnostics-modal-controls">
          <div className="diagnostics-filter-group" role="group" aria-label="Filtr podle úrovně">
            {LEVEL_FILTERS.map((level) => (
              <button
                key={level}
                type="button"
                className={`diagnostics-filter-btn${levelFilter === level ? ' active' : ''}`}
                onClick={() => setLevelFilter(level)}
                aria-pressed={levelFilter === level}
              >
                {FILTER_LABELS[level]}
              </button>
            ))}
          </div>
          <div className="diagnostics-actions">
            <button type="button" className="diagnostics-action-btn" onClick={() => void handleCopy()}>
              Kopírovat jako Markdown
            </button>
            <button
              type="button"
              className="diagnostics-action-btn danger"
              onClick={handleClear}
              disabled={entries.length === 0}
            >
              Smazat logy
            </button>
          </div>
        </div>

        {status && (
          <div className={`diagnostics-status ${status.kind}`} role="status">
            {status.message}
          </div>
        )}

        <div className="diagnostics-log-list">
          {visibleEntries.length === 0 ? (
            <p className="diagnostics-empty">
              {entries.length === 0 ? 'Žádné logy k zobrazení.' : 'Žádné záznamy pro zvolený filtr.'}
            </p>
          ) : (
            visibleEntries.map((entry, index) => (
              <div
                key={`${entry.timestamp}-${index}`}
                className={`diagnostics-log-entry level-${entry.level}`}
              >
                <div className="diagnostics-log-meta">
                  <span className={`diagnostics-level-badge level-${entry.level}`}>
                    {entry.level.toUpperCase()}
                  </span>
                  <span className="diagnostics-log-scope">{entry.scope}</span>
                  <time className="diagnostics-log-time" dateTime={entry.timestamp}>
                    {entry.timestamp}
                  </time>
                </div>
                <div className="diagnostics-log-message">{entry.message}</div>
                {entry.data && <pre className="diagnostics-log-data">{entry.data}</pre>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
