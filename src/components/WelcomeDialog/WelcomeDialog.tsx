import { useState, useEffect, useCallback } from 'react';
import { Piano, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioStore } from '../../stores/useAudioStore';
import { useSampleLibraryStore } from '../../stores/useSampleLibraryStore';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { APP_NAME, APP_VERSION_LABEL } from '../../config/version';

interface WelcomeDialogProps {
  onClose: () => void;
}

export function WelcomeDialog({ onClose }: WelcomeDialogProps) {
  const { t } = useTranslation('common');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioInitialized = useAudioStore((state) => state.initialized);

  const handlePlay = useCallback(async () => {
    if (audioInitialized) {
      onClose();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await useSampleLibraryStore.getState().initialize();
      const initialized = await audioRuntime.initializeAudio();
      if (initialized) {
        onClose();
      } else {
        setError(t('welcome.initError'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('welcome.initError'));
    } finally {
      setLoading(false);
    }
  }, [audioInitialized, onClose, t]);

  useEffect(() => {
    const isElectron = typeof window !== 'undefined' && !!window.electronAPI;
    if (isElectron && !audioInitialized && !loading) {
      void handlePlay();
    }
  }, [audioInitialized, loading, handlePlay]);

  if (audioInitialized) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-dialog-title"
        className="z-50 flex w-full max-w-md flex-col items-center rounded-2xl border border-h-border bg-h-surface p-8 text-center text-h-text shadow-2xl"
      >
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-h-brand text-h-bg">
          <Piano className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 id="welcome-dialog-title" className="text-xl font-semibold tracking-tight">
          {t('welcome.title', { appName: APP_NAME })}
        </h2>
        <div className="mt-1 font-mono text-xs text-h-muted">{APP_VERSION_LABEL}</div>
        <p className="mt-4 text-sm text-h-muted">{t('welcome.description')}</p>
        <button
          type="button"
          onClick={() => void handlePlay()}
          disabled={loading}
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-h-brand px-6 text-sm font-semibold text-h-bg transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          <span>{loading ? t('welcome.initializing') : t('welcome.startAudio')}</span>
        </button>
        {error && <p className="mt-3 text-xs text-h-danger">{error}</p>}
      </div>
    </div>
  );
}
