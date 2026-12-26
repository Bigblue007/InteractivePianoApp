import { useEffect, useState } from 'react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { useAudioStore } from '../../stores/useAudioStore';
import './AudioInitButton.css';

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
      <div className="audio-init-button">
        <span className="status-success">✓ Audio inicializováno</span>
      </div>
    );
  }

  return (
    <div className="audio-init-button">
      <button type="button" onClick={() => void handleInitialize()} disabled={loading}>
        {loading ? 'Inicializace...' : 'Zapnout zvuk'}
      </button>
      <p className="auto-init-hint">(nebo klikněte na klávesu)</p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
