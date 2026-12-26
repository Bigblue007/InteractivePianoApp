import { useEffect, useState } from 'react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { useAudioStore } from '../../stores/useAudioStore';

export function AudioInitButton() {
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioInitialized = useAudioStore((state) => state.initialized);

  useEffect(() => {
    if (audioInitialized && !initialized) {
      setInitialized(true);
    }
  }, [audioInitialized, initialized]);

  const handleInitialize = async () => {
    setLoading(true);
    setError(null);
    try {
      const ok = await audioRuntime.initializeAudio();
      if (!ok) {
        setError(useAudioStore.getState().error ?? 'Nepodařilo se inicializovat audio');
        setInitialized(false);
      } else {
        setInitialized(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nepodařilo se inicializovat audio');
      setInitialized(false);
    } finally {
      setLoading(false);
    }
  };

  if (initialized) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-h-success">
        <span>✓ Audio inicializováno</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1 text-xs">
      <button
        type="button"
        onClick={() => void handleInitialize()}
        disabled={loading}
        className="h-8 rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90 disabled:opacity-60"
      >
        {loading ? 'Inicializace…' : 'Zapnout zvuk'}
      </button>
      <p className="text-h-muted">(nebo klikněte na klávesu)</p>
      {error && <p className="text-h-danger">{error}</p>}
    </div>
  );
}
