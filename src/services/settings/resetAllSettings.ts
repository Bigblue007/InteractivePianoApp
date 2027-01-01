import { audioRuntime } from '../audio/AudioRuntime';
import { DEFAULT_QWERTY_MAPPING_CONFIG } from '../input/qwertyMapper';
import { DEFAULT_VISUAL_CONFIG } from '../visual/schemas/visualConfig.schema';
import { useAppSettingsStore } from '../../stores/useAppSettingsStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useLocaleStore } from '../../stores/useLocaleStore';
import { useMIDIStore } from '../../stores/useMIDIStore';
import { useNotationStore } from '../../stores/useNotationStore';
import { useVisualStore } from '../../stores/useVisualStore';

export function resetAllApplicationSettings(): void {
  useVisualStore.getState().resetThemePreferences();
  useVisualStore.getState().updateVisualConfig({ ...DEFAULT_VISUAL_CONFIG });
  useNotationStore.getState().setStandard('jazz');
  useNotationStore.getState().setAccidentalPreference('auto');
  useAppSettingsStore.getState().resetAppPreferences();
  useLocaleStore.getState().resetLocalePreference();
  useMIDIStore.getState().resetMidiPreferences();
  useAudioStore.getState().resetInstrumentPreferences();
  audioRuntime.resetAudioOutputPreferences();
  audioRuntime.setQwertyConfig(DEFAULT_QWERTY_MAPPING_CONFIG);
  audioRuntime.syncKeyboardRange(DEFAULT_VISUAL_CONFIG.keyboardRange);
}
