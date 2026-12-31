import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRESET_ID, DEFAULT_SOUND_PRESETS } from '../../config/defaultSoundPresets';
import { DEFAULT_MASTER_VOLUME, useAudioStore } from '../../stores/useAudioStore';
import { audioRuntime } from './AudioRuntime';
import { CachedSoundBankLoader } from './soundBankLoader';

describe('AudioRuntime sample pack lifecycle', () => {
  beforeEach(() => {
    useAudioStore.getState().setInitialized(false);
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
    useAudioStore.getState().setError(null);
    useAudioStore.getState().resetOutputPreferences();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAudioStore.getState().setInitialized(false);
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
    useAudioStore.getState().setError(null);
    useAudioStore.getState().resetOutputPreferences();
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

describe('AudioRuntime master volume & mute', () => {
  beforeEach(() => {
    useAudioStore.getState().resetOutputPreferences();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAudioStore.getState().resetOutputPreferences();
  });

  it('forwards master volume and mute toggles to the underlying AudioEngine', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMasterVolume(0.7);
    expect(useAudioStore.getState().masterVolume).toBe(0.7);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(volumeSpy).toHaveBeenLastCalledWith(0.7);

    audioRuntime.toggleMute();
    expect(useAudioStore.getState().muted).toBe(true);
    expect(volumeSpy).toHaveBeenLastCalledWith(0);

    audioRuntime.toggleMute();
    expect(useAudioStore.getState().muted).toBe(false);
    expect(volumeSpy).toHaveBeenLastCalledWith(0.7);
  });

  it('auto-unmutes when raising volume above 0 while muted', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMuted(true);
    expect(volumeSpy).toHaveBeenLastCalledWith(0);

    audioRuntime.setMasterVolume(0.5);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(useAudioStore.getState().masterVolume).toBe(0.5);
    expect(volumeSpy).toHaveBeenLastCalledWith(0.5);
  });

  it('restores default volume when unmuting from 0%', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMasterVolume(0);
    expect(useAudioStore.getState().masterVolume).toBe(0);
    expect(volumeSpy).toHaveBeenLastCalledWith(0);

    audioRuntime.toggleMute();
    expect(useAudioStore.getState().muted).toBe(false);
    expect(useAudioStore.getState().masterVolume).toBe(DEFAULT_MASTER_VOLUME);
    expect(volumeSpy).toHaveBeenLastCalledWith(DEFAULT_MASTER_VOLUME);
  });

  it('resets audio output preferences back to default volume', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMasterVolume(0.4);
    audioRuntime.setMuted(true);
    audioRuntime.resetAudioOutputPreferences();

    expect(useAudioStore.getState().masterVolume).toBe(DEFAULT_MASTER_VOLUME);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(volumeSpy).toHaveBeenLastCalledWith(DEFAULT_MASTER_VOLUME);
  });
});
