import { create } from 'zustand';
import type { MidiDeviceInfo } from '../services/midi/ports/MidiProvider';

interface MIDIState {
  available: boolean;
  initialized: boolean;
  inputs: MidiDeviceInfo[];
  selectedInputId: string | null;
  error: string | null;

  setAvailable: (available: boolean) => void;
  setInitialized: (initialized: boolean) => void;
  setInputs: (inputs: MidiDeviceInfo[]) => void;
  selectInput: (id: string | null) => void;
  setError: (error: string | null) => void;
}

export const useMIDIStore = create<MIDIState>((set) => ({
  available: false,
  initialized: false,
  inputs: [],
  selectedInputId: null,
  error: null,

  setAvailable: (available) => set({ available }),
  setInitialized: (initialized) => set({ initialized }),
  setInputs: (inputs) => set({ inputs: [...inputs] }),
  selectInput: (selectedInputId) => set({ selectedInputId }),
  setError: (error) => set({ error }),
}));
