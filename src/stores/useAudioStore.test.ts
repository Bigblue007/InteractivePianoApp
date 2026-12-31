import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY,
  DEFAULT_MASTER_VOLUME,
  getEffectiveMasterVolume,
  loadStoredAudioOutputPreferences,
  parseAudioOutputPreferences,
  parseMasterVolume,
  useAudioStore,
} from './useAudioStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('useAudioStore output volume & mute preferences', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    useAudioStore.getState().resetOutputPreferences();
  });

  afterEach(() => {
    useAudioStore.getState().resetOutputPreferences();
    vi.unstubAllGlobals();
  });

  it('validates master volume strictly (fail-fast)', () => {
    expect(parseMasterVolume(0)).toBe(0);
    expect(parseMasterVolume(0.75)).toBe(0.75);
    expect(parseMasterVolume(1.5)).toBe(1.5);
    expect(parseMasterVolume(0.854)).toBe(0.85);

    expect(() => parseMasterVolume(-0.01)).toThrow(RangeError);
    expect(() => parseMasterVolume(1.55)).toThrow(RangeError);
    expect(() => parseMasterVolume(Number.NaN)).toThrow(RangeError);
    expect(() => parseMasterVolume('1.0')).toThrow(RangeError);
  });

  it('computes effective volume based on mute state', () => {
    expect(getEffectiveMasterVolume(0.8, false)).toBe(0.8);
    expect(getEffectiveMasterVolume(0.8, true)).toBe(0);
    expect(getEffectiveMasterVolume(0, false)).toBe(0);
  });

  it('validates AudioOutputPreferences schema and rejects invalid payloads', () => {
    expect(parseAudioOutputPreferences({ masterVolume: 1.2, muted: true })).toEqual({
      masterVolume: 1.2,
      muted: true,
    });
    expect(() => parseAudioOutputPreferences({ masterVolume: 3, muted: false })).toThrow();
    expect(() => parseAudioOutputPreferences({ masterVolume: 1, muted: 'yes' })).toThrow();
  });

  it('persists masterVolume and muted in localStorage and resets cleanly', () => {
    useAudioStore.getState().setMasterVolume(0.65);
    useAudioStore.getState().setMuted(true);

    expect(useAudioStore.getState().masterVolume).toBe(0.65);
    expect(useAudioStore.getState().muted).toBe(true);
    expect(loadStoredAudioOutputPreferences()).toEqual({
      masterVolume: 0.65,
      muted: true,
    });

    useAudioStore.getState().resetOutputPreferences();
    expect(useAudioStore.getState().masterVolume).toBe(DEFAULT_MASTER_VOLUME);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(loadStoredAudioOutputPreferences()).toEqual({
      masterVolume: DEFAULT_MASTER_VOLUME,
      muted: false,
    });
  });

  it('falls back to defaults when localStorage contains invalid JSON or out-of-range values', () => {
    storage.setItem(AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY, '{broken json');
    expect(loadStoredAudioOutputPreferences()).toEqual({
      masterVolume: DEFAULT_MASTER_VOLUME,
      muted: false,
    });

    storage.setItem(
      AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ masterVolume: 99, muted: false }),
    );
    expect(loadStoredAudioOutputPreferences()).toEqual({
      masterVolume: DEFAULT_MASTER_VOLUME,
      muted: false,
    });
  });
});
