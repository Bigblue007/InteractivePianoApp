import { useEffect, useState } from 'react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { useAppSettingsStore } from '../../stores/useAppSettingsStore';
import { useMIDIStore } from '../../stores/useMIDIStore';
import { DropdownSelect } from '../common/DropdownSelect/DropdownSelect';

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
      <span
        className="hidden lg:inline-flex h-8 items-center rounded-lg border border-h-border bg-h-elevated px-2 text-h-muted"
        title="Web MIDI API není v tomto prostředí dostupné"
      >
        MIDI n/a
      </span>
    );
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      {inputs.length === 0 ? (
        <button
          type="button"
          onClick={() => void handleConnect()}
          disabled={connecting}
          title={error ?? 'Vyhledat a připojit MIDI klaviaturu'}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 text-xs text-h-text hover:border-h-brand disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          <span className="h-2 w-2 rounded-full bg-h-muted" />
          <span className="whitespace-nowrap">
            {connecting ? 'Hledám…' : 'MIDI'}
          </span>
        </button>
      ) : (
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="h-2 w-2 flex-shrink-0 rounded-full bg-h-success"
            title="MIDI připojeno"
          />
          <DropdownSelect
            id="midi-input-select"
            ariaLabel="MIDI vstup"
            value={selectedInputId ?? ''}
            options={[
              { value: '', label: '— MIDI —' },
              ...inputs.map((input) => ({ value: input.id, label: input.name })),
            ]}
            onChange={handleSelectInput}
            title={error ?? 'Vybrané MIDI zařízení'}
            menuWidthClassName="min-w-[180px]"
            footerAction={{
              label: 'Nastavit MIDI a vstupy…',
              onClick: () => useAppSettingsStore.getState().openSettings('midi-input'),
            }}
            triggerClassName="h-8 max-w-[140px] rounded-lg border border-h-border bg-h-elevated px-2 text-xs text-h-text hover:border-h-brand"
          />
        </div>
      )}
    </div>
  );
}
