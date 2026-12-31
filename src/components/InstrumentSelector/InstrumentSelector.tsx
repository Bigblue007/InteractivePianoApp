import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { SoundPreset } from '../../services/audio/schemas/soundPreset.schema';
import { useAppSettingsStore } from '../../stores/useAppSettingsStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { logger } from '../../utils/logger';
import {
  DropdownSelect,
  type DropdownSelectOption,
} from '../common/DropdownSelect/DropdownSelect';

const CATEGORY_ORDER: readonly SoundPreset['category'][] = [
  'piano',
  'layered',
  'epiano',
  'organ',
  'strings',
  'synth',
];

export function InstrumentSelector() {
  const { t } = useTranslation(['hud', 'music']);
  const presets = useAudioStore((state) => state.presets);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const loadingPresetId = useAudioStore((state) => state.loadingPresetId);
  const audioInitialized = useAudioStore((state) => state.initialized);
  const error = useAudioStore((state) => state.error);

  const options = useMemo<DropdownSelectOption[]>(() => {
    const ordered: DropdownSelectOption[] = [];
    for (const category of CATEGORY_ORDER) {
      const categoryLabel = t(`music:categories.${category}`);
      const categoryPresets = presets.filter((preset) => preset.category === category);
      for (const preset of categoryPresets) {
        ordered.push({
          value: preset.id,
          label: preset.name,
          group: categoryLabel,
          indicator: preset.id === activePresetId && audioInitialized ? '✓' : undefined,
        });
      }
    }
    return ordered;
  }, [presets, activePresetId, audioInitialized, t]);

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
      <DropdownSelect
        id="instrument-select"
        ariaLabel={t('hud:instrument.ariaLabel')}
        value={activePresetId}
        options={options}
        onChange={(presetId) => {
          void handleSelect(presetId);
        }}
        disabled={isLoading}
        title={
          error
            ? t('hud:instrument.errorTitle', { error })
            : t('hud:instrument.selectTitle')
        }
        menuWidthClassName="min-w-[230px]"
        footerAction={{
          label: t('hud:instrument.manageBanks'),
          onClick: () => useAppSettingsStore.getState().openSettings('audio'),
        }}
        triggerClassName={`h-8 max-w-[165px] rounded-lg border bg-h-elevated px-2 text-xs text-h-text ${
          error ? 'border-h-danger' : 'border-h-border hover:border-h-brand'
        }`}
      />
    </div>
  );
}
