import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { SoundPreset } from '../../services/audio/schemas/soundPreset.schema';
import { useAudioStore } from '../../stores/useAudioStore';
import { logger } from '../../utils/logger';

const CATEGORY_ORDER: readonly SoundPreset['category'][] = [
  'piano',
  'layered',
  'epiano',
  'organ',
  'strings',
  'synth',
];

const CATEGORY_LABELS: Record<SoundPreset['category'], string> = {
  piano: 'Akustická piana',
  layered: 'Vrstvené (Layered)',
  epiano: 'Elektrická piana',
  organ: 'Varhany',
  strings: 'Smyčce',
  synth: 'Syntetické (Synth)',
};

export function InstrumentSelector() {
  const presets = useAudioStore((state) => state.presets);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const loadingPresetId = useAudioStore((state) => state.loadingPresetId);
  const audioInitialized = useAudioStore((state) => state.initialized);
  const error = useAudioStore((state) => state.error);

  if (presets.length === 0) {
    return null;
  }

  const handleSelect = async (presetId: string) => {
    try {
      await audioRuntime.loadPreset(presetId);
    } catch (err) {
      logger.error('InstrumentSelector', 'Chyba při načítání presetu', err);
    }
  };

  const isLoading = loadingPresetId !== null;

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <label htmlFor="instrument-select" className="sr-only">
        Nástroj
      </label>
      <select
        id="instrument-select"
        value={activePresetId}
        onChange={(event) => {
          void handleSelect(event.target.value);
        }}
        disabled={isLoading}
        title={error ? `Chyba audia: ${error}` : 'Výběr zvukového presetu'}
        className={`h-8 max-w-[165px] truncate rounded-lg border bg-h-elevated px-2 text-xs text-h-text focus-visible:outline-2 focus-visible:outline-h-brand disabled:opacity-60 ${
          error ? 'border-h-danger' : 'border-h-border hover:border-h-brand'
        }`}
      >
        {CATEGORY_ORDER.map((category) => {
          const categoryPresets = presets.filter((preset) => preset.category === category);
          if (categoryPresets.length === 0) {
            return null;
          }
          return (
            <optgroup key={category} label={CATEGORY_LABELS[category]}>
              {categoryPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name} {preset.id === activePresetId && audioInitialized ? '✓' : ''}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </div>
  );
}
