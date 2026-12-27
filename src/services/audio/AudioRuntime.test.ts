import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRESET_ID, DEFAULT_SOUND_PRESETS } from '../../config/defaultSoundPresets';
import { useAudioStore } from '../../stores/useAudioStore';
import { audioRuntime } from './AudioRuntime';
import { CachedSoundBankLoader } from './soundBankLoader';

describe('AudioRuntime sample pack lifecycle', () => {
  beforeEach(() => {
    useAudioStore.getState().setInitialized(false);
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
    useAudioStore.getState().setError(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAudioStore.getState().setInitialized(false);
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
    useAudioStore.getState().setError(null);
  });

  it('evicts the uninstalled userData bank from RAM cache', async () => {
    const evictSpy = vi.spyOn(CachedSoundBankLoader.prototype, 'evictCacheEntry');

    await audioRuntime.handleSamplePackUninstalled(
      'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
      ['musescore-general-concert-grand'],
    );

    expect(evictSpy).toHaveBeenCalledTimes(1);
    expect(evictSpy).toHaveBeenCalledWith(
      'userData',
      'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
    );
  });

  it('safely switches to DEFAULT_PRESET_ID when the active preset was uninstalled', async () => {
    const evictSpy = vi.spyOn(CachedSoundBankLoader.prototype, 'evictCacheEntry');
    useAudioStore.getState().setActivePreset('musescore-general-concert-grand');

    await audioRuntime.handleSamplePackUninstalled(
      'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
      ['musescore-general-concert-grand'],
    );

    expect(evictSpy).toHaveBeenCalledTimes(1);
    expect(useAudioStore.getState().activePresetId).toBe(DEFAULT_PRESET_ID);
    expect(useAudioStore.getState().error).toBeNull();
  });

  it('keeps the active preset when a different userData preset is uninstalled', async () => {
    const loadPresetSpy = vi.spyOn(audioRuntime, 'loadPreset');
    useAudioStore.getState().setActivePreset('musescore-general-concert-grand');

    await audioRuntime.handleSamplePackUninstalled(
      'soundfonts/packs/other-pack/Other.sf3',
      ['other-pack-preset'],
    );

    expect(loadPresetSpy).not.toHaveBeenCalled();
    expect(useAudioStore.getState().activePresetId).toBe('musescore-general-concert-grand');
  });
});
