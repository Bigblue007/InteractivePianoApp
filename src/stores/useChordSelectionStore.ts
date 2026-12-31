import { create } from 'zustand';

const MIN_OCTAVE_OFFSET = -3;
const MAX_OCTAVE_OFFSET = 3;
const MIN_INVERSION = 0;
const MAX_INVERSION = 3;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

interface ChordSelectionState {
  selectedRoot: string;
  selectedType: string;
  octaveOffset: number;
  inversion: number;
  showOnKeyboard: boolean;

  setSelectedRoot: (root: string) => void;
  setSelectedType: (type: string) => void;
  setOctaveOffset: (offset: number) => void;
  setInversion: (inversion: number) => void;
  setShowOnKeyboard: (enabled: boolean) => void;
  toggleShowOnKeyboard: () => void;
  reset: () => void;
}

const DEFAULT_STATE = {
  selectedRoot: 'C',
  selectedType: '',
  octaveOffset: 0,
  inversion: 0,
  showOnKeyboard: false,
} as const;

export const useChordSelectionStore = create<ChordSelectionState>((set) => ({
  ...DEFAULT_STATE,

  setSelectedRoot: (selectedRoot) =>
    set({
      selectedRoot,
      octaveOffset: 0,
      inversion: 0,
      showOnKeyboard: true,
    }),

  setSelectedType: (selectedType) =>
    set({
      selectedType,
      octaveOffset: 0,
      inversion: 0,
      showOnKeyboard: true,
    }),

  setOctaveOffset: (offset) =>
    set({
      octaveOffset: clampInt(offset, MIN_OCTAVE_OFFSET, MAX_OCTAVE_OFFSET),
      showOnKeyboard: true,
    }),

  setInversion: (inversion) =>
    set({
      inversion: clampInt(inversion, MIN_INVERSION, MAX_INVERSION),
      showOnKeyboard: true,
    }),

  setShowOnKeyboard: (showOnKeyboard) => set({ showOnKeyboard }),

  toggleShowOnKeyboard: () =>
    set((state) => ({ showOnKeyboard: !state.showOnKeyboard })),

  reset: () => set({ ...DEFAULT_STATE }),
}));
