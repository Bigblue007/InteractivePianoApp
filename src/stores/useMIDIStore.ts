import { z } from 'zod';
import { create } from 'zustand';
import type { MidiDeviceInfo } from '../services/midi/ports/MidiProvider';
import { logger } from '../utils/logger';

export const MIDI_PREFERENCES_STORAGE_KEY = 'harmonia:midi-preferences:v1';

export const MidiPreferencesSchema = z.object({
  autoConnect: z.boolean().default(true),
  preferredDeviceName: z.string().min(1).max(256).nullable().default(null),
});

export type MidiPreferences = z.infer<typeof MidiPreferencesSchema>;

export const DEFAULT_MIDI_PREFERENCES: MidiPreferences = {
  autoConnect: true,
  preferredDeviceName: null,
};

function getStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredMidiPreferences(): MidiPreferences {
  const storage = getStorage();
  if (!storage) {
    return { ...DEFAULT_MIDI_PREFERENCES };
  }
  const raw = storage.getItem(MIDI_PREFERENCES_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_MIDI_PREFERENCES };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = MidiPreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn('useMIDIStore', 'Stored MIDI preferences are invalid, restoring defaults');
      return { ...DEFAULT_MIDI_PREFERENCES };
    }
    return result.data;
  } catch (error) {
    logger.warn('useMIDIStore', 'Failed to load MIDI preferences from localStorage', error);
    return { ...DEFAULT_MIDI_PREFERENCES };
  }
}

function saveMidiPreferences(preferences: MidiPreferences): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(MIDI_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    logger.warn('useMIDIStore', 'Failed to persist MIDI preferences to localStorage', error);
  }
}

export function selectAutoConnectTarget(
  devices: readonly MidiDeviceInfo[],
  currentSelectedId: string | null,
  preferences: MidiPreferences,
  manuallyDisconnected: boolean,
): MidiDeviceInfo | null {
  if (!preferences.autoConnect || manuallyDisconnected || currentSelectedId !== null) {
    return null;
  }
  const connected = devices.filter((device) => device.state === 'connected');
  if (connected.length === 0) {
    return null;
  }
  if (preferences.preferredDeviceName !== null) {
    const preferred = connected.find(
      (device) => device.name === preferences.preferredDeviceName,
    );
    if (preferred) {
      return preferred;
    }
  }
  if (connected.length === 1) {
    return connected[0];
  }
  return null;
}

interface MIDIState {
  available: boolean;
  initialized: boolean;
  inputs: MidiDeviceInfo[];
  selectedInputId: string | null;
  error: string | null;
  autoConnect: boolean;
  preferredDeviceName: string | null;

  setAvailable: (available: boolean) => void;
  setInitialized: (initialized: boolean) => void;
  setInputs: (inputs: MidiDeviceInfo[]) => void;
  selectInput: (id: string | null) => void;
  setError: (error: string | null) => void;
  setAutoConnect: (enabled: boolean) => void;
  setPreferredDeviceName: (name: string | null) => void;
  resetMidiPreferences: () => void;
}

const initialPreferences = loadStoredMidiPreferences();

export const useMIDIStore = create<MIDIState>((set, get) => ({
  available: false,
  initialized: false,
  inputs: [],
  selectedInputId: null,
  error: null,
  autoConnect: initialPreferences.autoConnect,
  preferredDeviceName: initialPreferences.preferredDeviceName,

  setAvailable: (available) => set({ available }),
  setInitialized: (initialized) => set({ initialized }),
  setInputs: (inputs) => set({ inputs: [...inputs] }),
  selectInput: (selectedInputId) => set({ selectedInputId }),
  setError: (error) => set({ error }),

  setAutoConnect: (enabled) => {
    const nextEnabled = Boolean(enabled);
    const nextPrefs: MidiPreferences = {
      autoConnect: nextEnabled,
      preferredDeviceName: get().preferredDeviceName,
    };
    saveMidiPreferences(nextPrefs);
    set({ autoConnect: nextEnabled });
  },

  setPreferredDeviceName: (name) => {
    const normalized = name !== null && name.trim().length > 0 ? name.trim() : null;
    const nextPrefs: MidiPreferences = {
      autoConnect: get().autoConnect,
      preferredDeviceName: normalized,
    };
    saveMidiPreferences(nextPrefs);
    set({ preferredDeviceName: normalized });
  },

  resetMidiPreferences: () => {
    const defaults: MidiPreferences = { ...DEFAULT_MIDI_PREFERENCES };
    saveMidiPreferences(defaults);
    set(defaults);
  },
}));
