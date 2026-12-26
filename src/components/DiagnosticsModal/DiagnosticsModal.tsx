import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

export function DiagnosticsModal({ onClose }: DiagnosticsModalProps) {
  const [entries, setEntries] = useState<readonly LogEntry[]>(() => logger.getEntries());
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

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

  const handleCopy = useCallback(async () => {
    if (!navigator.clipboard) {
      showStatus('error', 'Schránka není v tomto prostředí dostupná');
      return;
    }
    try {
      await navigator.clipboard.writeText(logger.exportMarkdown());
      showStatus('success', 'Markdown zkopírován do schránky');
    } catch {
      showStatus('error', 'Kopírování do schránky selhalo');
    }
  }, [showStatus]);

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
          <div>
            <h2 id="diagnostics-modal-title">Diagnostické logy</h2>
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
            <button type="button" className="diagnostics-action-btn" onClick={handleCopy}>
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
