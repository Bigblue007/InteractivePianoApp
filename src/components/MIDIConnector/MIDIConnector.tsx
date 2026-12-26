import { useEffect, useState } from 'react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { useMIDIStore } from '../../stores/useMIDIStore';
import './MIDIConnector.css';

export function MIDIConnector() {
  const available = useMIDIStore((state) => state.available);
  const inputs = useMIDIStore((state) => state.inputs);
  const selectedInputId = useMIDIStore((state) => state.selectedInputId);
  const error = useMIDIStore((state) => state.error);
  const setAvailable = useMIDIStore((state) => state.setAvailable);

  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const provider = audioRuntime.getMidiProvider();
    setAvailable(provider.isSupported());
  }, [setAvailable]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await audioRuntime.initializeMidi();
    } catch {
      // Chyba je zalogována a uložena v useMIDIStore
    } finally {
      setConnecting(false);
    }
  };

  const handleSelectInput = (inputId: string) => {
    audioRuntime.selectMidiInput(inputId.length > 0 ? inputId : null);
  };

  if (!available) {
    return (
      <div className="midi-connector">
        <p className="error">Web MIDI API není v tomto prostředí dostupné.</p>
      </div>
    );
  }

  return (
    <div className="midi-connector">
      {inputs.length === 0 ? (
        <button type="button" onClick={() => void handleConnect()} disabled={connecting}>
          {connecting ? 'Připojování...' : 'Připojit MIDI zařízení'}
        </button>
      ) : (
        <div>
          <label htmlFor="midi-input-select">MIDI vstup:</label>
          <select
            id="midi-input-select"
            value={selectedInputId ?? ''}
            onChange={(e) => handleSelectInput(e.target.value)}
          >
            <option value="">— Vyberte zařízení —</option>
            {inputs.map((input) => (
              <option key={input.id} value={input.id}>
                {input.name} ({input.state})
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <div className="error">
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}
