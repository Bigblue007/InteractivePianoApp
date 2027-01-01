import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MidiDeviceInfo } from '../services/midi/ports/MidiProvider';
import {
  DEFAULT_MIDI_PREFERENCES,
  MIDI_PREFERENCES_STORAGE_KEY,
  MidiPreferencesSchema,
  loadStoredMidiPreferences,
  selectAutoConnectTarget,
  useMIDIStore,
} from './useMIDIStore';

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

const YAMAHA_P225: MidiDeviceInfo = {
  id: 'midir:0:P-Series-1',
  name: 'P-Series-1',
  manufacturer: 'Yamaha',
  state: 'connected',
  backend: 'native-midir',
};

const LOOP_MIDI: MidiDeviceInfo = {
  id: 'midir:1:loopMIDI Port',
  name: 'loopMIDI Port',
  manufacturer: null,
  state: 'connected',
  backend: 'native-midir',
};

const DISCONNECTED_KEYB: MidiDeviceInfo = {
  id: 'midir:2:Old Piano',
  name: 'Old Piano',
  manufacturer: null,
  state: 'disconnected',
  backend: 'native-midir',
};

describe('useMIDIStore preferences & persistence', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    useMIDIStore.getState().resetMidiPreferences();
  });

  afterEach(() => {
    useMIDIStore.getState().resetMidiPreferences();
    vi.unstubAllGlobals();
  });

  it('validates MidiPreferencesSchema with strict fail-fast rules', () => {
    expect(MidiPreferencesSchema.parse({})).toEqual(DEFAULT_MIDI_PREFERENCES);
    expect(
      MidiPreferencesSchema.parse({ autoConnect: false, preferredDeviceName: 'P-Series-1' }),
    ).toEqual({
      autoConnect: false,
      preferredDeviceName: 'P-Series-1',
    });
    expect(() =>
      MidiPreferencesSchema.parse({ autoConnect: 'yes', preferredDeviceName: null }),
    ).toThrow();
    expect(() =>
      MidiPreferencesSchema.parse({ autoConnect: true, preferredDeviceName: '' }),
    ).toThrow();
  });

  it('persists autoConnect and preferredDeviceName and resets cleanly', () => {
    useMIDIStore.getState().setAutoConnect(false);
    useMIDIStore.getState().setPreferredDeviceName('  P-Series-1  ');

    expect(useMIDIStore.getState().autoConnect).toBe(false);
    expect(useMIDIStore.getState().preferredDeviceName).toBe('P-Series-1');
    expect(loadStoredMidiPreferences()).toEqual({
      autoConnect: false,
      preferredDeviceName: 'P-Series-1',
    });

    useMIDIStore.getState().setPreferredDeviceName('   ');
    expect(useMIDIStore.getState().preferredDeviceName).toBeNull();

    useMIDIStore.getState().resetMidiPreferences();
    expect(useMIDIStore.getState().autoConnect).toBe(true);
    expect(useMIDIStore.getState().preferredDeviceName).toBeNull();
    expect(loadStoredMidiPreferences()).toEqual(DEFAULT_MIDI_PREFERENCES);
  });

  it('falls back to defaults when localStorage contains malformed JSON or invalid schema', () => {
    storage.setItem(MIDI_PREFERENCES_STORAGE_KEY, '{not-json');
    expect(loadStoredMidiPreferences()).toEqual(DEFAULT_MIDI_PREFERENCES);

    storage.setItem(
      MIDI_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ autoConnect: true, preferredDeviceName: '' }),
    );
    expect(loadStoredMidiPreferences()).toEqual(DEFAULT_MIDI_PREFERENCES);
  });
});

describe('selectAutoConnectTarget', () => {
  it('selects the sole connected device when no preferred device is stored', () => {
    const target = selectAutoConnectTarget(
      [YAMAHA_P225, DISCONNECTED_KEYB],
      null,
      { autoConnect: true, preferredDeviceName: null },
      false,
    );
    expect(target?.id).toBe(YAMAHA_P225.id);
  });

  it('prefers the remembered device name when multiple MIDI ports are connected', () => {
    const target = selectAutoConnectTarget(
      [LOOP_MIDI, YAMAHA_P225],
      null,
      { autoConnect: true, preferredDeviceName: 'P-Series-1' },
      false,
    );
    expect(target?.id).toBe(YAMAHA_P225.id);
  });

  it('returns null when multiple unknown devices are connected so it does not guess', () => {
    const target = selectAutoConnectTarget(
      [LOOP_MIDI, YAMAHA_P225],
      null,
      { autoConnect: true, preferredDeviceName: null },
      false,
    );
    expect(target).toBeNull();
  });

  it('returns null when autoConnect is disabled, manually disconnected, or already selected', () => {
    expect(
      selectAutoConnectTarget(
        [YAMAHA_P225],
        null,
        { autoConnect: false, preferredDeviceName: 'P-Series-1' },
        false,
      ),
    ).toBeNull();

    expect(
      selectAutoConnectTarget(
        [YAMAHA_P225],
        null,
        { autoConnect: true, preferredDeviceName: 'P-Series-1' },
        true,
      ),
    ).toBeNull();

    expect(
      selectAutoConnectTarget(
        [YAMAHA_P225],
        YAMAHA_P225.id,
        { autoConnect: true, preferredDeviceName: 'P-Series-1' },
        false,
      ),
    ).toBeNull();
  });
});
