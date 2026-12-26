import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { SoundPreset } from '../../services/audio/schemas/soundPreset.schema';
import { useAudioStore } from '../../stores/useAudioStore';
import { logger } from '../../utils/logger';
import './InstrumentSelector.css';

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
  const activePreset = presets.find((preset) => preset.id === activePresetId);

  return (
    <div className="instrument-selector">
      <label htmlFor="instrument-select">Nástroj:</label>
      <div className="instrument-selector-wrapper">
        <select
          id="instrument-select"
          value={activePresetId}
          onChange={(e) => {
            void handleSelect(e.target.value);
          }}
          disabled={isLoading}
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
        {isLoading && activePreset && (
          <div className="sample-loading-indicator">
            <div className="loading-spinner"></div>
            <span className="loading-text">Načítání presetu...</span>
          </div>
        )}
      </div>
      {error && (
        <div
          className="instrument-error-message"
          style={{ color: '#ff6b6b', fontSize: '0.85em', marginTop: '5px' }}
        >
          Chyba: {error}
        </div>
      )}
    </div>
  );
}
