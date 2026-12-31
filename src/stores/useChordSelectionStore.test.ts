import { beforeEach, describe, expect, it } from 'vitest';
import { useChordSelectionStore } from './useChordSelectionStore';

describe('useChordSelectionStore', () => {
  beforeEach(() => {
    useChordSelectionStore.getState().reset();
  });

  it('starts with default C major and keyboard highlight disabled', () => {
    const state = useChordSelectionStore.getState();
    expect(state.selectedRoot).toBe('C');
    expect(state.selectedType).toBe('');
    expect(state.octaveOffset).toBe(0);
    expect(state.inversion).toBe(0);
    expect(state.showOnKeyboard).toBe(false);
  });

  it('resets octave and inversion and enables highlight when changing root or type', () => {
    useChordSelectionStore.getState().setOctaveOffset(2);
    useChordSelectionStore.getState().setInversion(2);
    useChordSelectionStore.getState().setShowOnKeyboard(false);

    useChordSelectionStore.getState().setSelectedRoot('D');
    let state = useChordSelectionStore.getState();
    expect(state.selectedRoot).toBe('D');
    expect(state.octaveOffset).toBe(0);
    expect(state.inversion).toBe(0);
    expect(state.showOnKeyboard).toBe(true);

    useChordSelectionStore.getState().setOctaveOffset(-1);
    useChordSelectionStore.getState().setInversion(3);
    useChordSelectionStore.getState().setShowOnKeyboard(false);

    useChordSelectionStore.getState().setSelectedType('m7');
    state = useChordSelectionStore.getState();
    expect(state.selectedType).toBe('m7');
    expect(state.octaveOffset).toBe(0);
    expect(state.inversion).toBe(0);
    expect(state.showOnKeyboard).toBe(true);
  });

  it('clamps octaveOffset to -3..3 and inversion to 0..3', () => {
    useChordSelectionStore.getState().setOctaveOffset(99);
    expect(useChordSelectionStore.getState().octaveOffset).toBe(3);

    useChordSelectionStore.getState().setOctaveOffset(-99);
    expect(useChordSelectionStore.getState().octaveOffset).toBe(-3);

    useChordSelectionStore.getState().setInversion(10);
    expect(useChordSelectionStore.getState().inversion).toBe(3);

    useChordSelectionStore.getState().setInversion(-5);
    expect(useChordSelectionStore.getState().inversion).toBe(0);
  });

  it('toggles showOnKeyboard without losing selected chord state', () => {
    useChordSelectionStore.getState().setSelectedRoot('F');
    useChordSelectionStore.getState().setSelectedType('maj7');
    useChordSelectionStore.getState().setInversion(1);
    useChordSelectionStore.getState().setOctaveOffset(-1);

    useChordSelectionStore.getState().toggleShowOnKeyboard();
    let state = useChordSelectionStore.getState();
    expect(state.showOnKeyboard).toBe(false);
    expect(state.selectedRoot).toBe('F');
    expect(state.selectedType).toBe('maj7');
    expect(state.inversion).toBe(1);
    expect(state.octaveOffset).toBe(-1);

    useChordSelectionStore.getState().toggleShowOnKeyboard();
    state = useChordSelectionStore.getState();
    expect(state.showOnKeyboard).toBe(true);
  });
});
