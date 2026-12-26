import { create } from 'zustand';
import {
  DEFAULT_PRESET_ID,
  DEFAULT_SOUND_PRESETS,
} from '../config/defaultSoundPresets';
import type { AudioLatencyStats } from '../services/audio/ports/AudioEngine';
import type { SoundPreset } from '../services/audio/schemas/soundPreset.schema';

interface AudioState {
  presets: readonly SoundPreset[];
  activePresetId: string;
  loadingPresetId: string | null;
  initialized: boolean;
  error: string | null;
  latencyStats: AudioLatencyStats | null;

  setPresets: (presets: readonly SoundPreset[]) => void;
  setActivePreset: (id: string) => void;
  setLoadingPreset: (id: string | null) => void;
  setInitialized: (initialized: boolean) => void;
  setError: (error: string | null) => void;
  setLatencyStats: (stats: AudioLatencyStats | null) => void;
}

export const useAudioStore = create<AudioState>((set) => ({
  presets: [...DEFAULT_SOUND_PRESETS],
  activePresetId: DEFAULT_PRESET_ID,
  loadingPresetId: null,
  initialized: false,
  error: null,
  latencyStats: null,

  setPresets: (presets) => set({ presets: [...presets] }),
  setActivePreset: (activePresetId) => set({ activePresetId }),
  setLoadingPreset: (loadingPresetId) => set({ loadingPresetId }),
  setInitialized: (initialized) => set({ initialized }),
  setError: (error) => set({ error }),
  setLatencyStats: (latencyStats) => set({ latencyStats }),
}));
