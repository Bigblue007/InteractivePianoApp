import { describe, expect, it } from 'vitest';
import {
  KEYBOARD_RANGE_SPECS,
  createKeyboardRangeAdapter,
  detectKeyboardRangePreset,
  getKeyboardRangeSpec,
} from './keyboardRangeAdapter';

describe('keyboardRangeAdapter — rozsahy klaviatury', () => {
  it('defines deterministic specs for 25/49/61/88 keys', () => {
    expect(getKeyboardRangeSpec(25)).toEqual({
      preset: 25,
      startMidi: 60,
      endMidi: 84,
      whiteKeyCount: 15,
    });
    expect(getKeyboardRangeSpec(49)).toEqual({
      preset: 49,
      startMidi: 36,
      endMidi: 84,
      whiteKeyCount: 29,
    });
    expect(getKeyboardRangeSpec(61)).toEqual({
      preset: 61,
      startMidi: 36,
      endMidi: 96,
      whiteKeyCount: 36,
    });
    expect(getKeyboardRangeSpec(88)).toEqual({
      preset: 88,
      startMidi: 21,
      endMidi: 108,
      whiteKeyCount: 52,
    });
    expect(Object.keys(KEYBOARD_RANGE_SPECS)).toEqual(['25', '49', '61', '88']);
    expect(() => getKeyboardRangeSpec(76)).toThrow();
    expect(() => getKeyboardRangeSpec('88')).toThrow();
  });

  it('validates preset and strategy fail-fast', () => {
    expect(() => createKeyboardRangeAdapter(76, 'octave-fold')).toThrow();
    expect(() => createKeyboardRangeAdapter(88, 'clamp')).toThrow();
    expect(() => createKeyboardRangeAdapter(88, 'highlight-edge')).not.toThrow();
    expect(() => createKeyboardRangeAdapter(25, 'octave-fold')).not.toThrow();
  });

  it('detects the smallest preset that fits a MIDI range', () => {
    expect(detectKeyboardRangePreset([])).toBeNull();
    expect(detectKeyboardRangePreset([60, 72, 84])).toBe(25);
    expect(detectKeyboardRangePreset([60, 61, 83])).toBe(25);
    expect(detectKeyboardRangePreset([36, 60, 84])).toBe(49);
    expect(detectKeyboardRangePreset([36, 60, 96])).toBe(61);
    expect(detectKeyboardRangePreset([21, 60, 108])).toBe(88);
    expect(detectKeyboardRangePreset([20, 60, 108])).toBeNull();
    expect(detectKeyboardRangePreset([0, 127])).toBeNull();
    expect(() => detectKeyboardRangePreset([60, 128])).toThrow(/Neplatné MIDI číslo noty/);
  });
});

describe('keyboardRangeAdapter — highlight-edge strategie', () => {
  const adapter = createKeyboardRangeAdapter(25, 'highlight-edge');

  it('keeps in-range notes unchanged', () => {
    expect(adapter.spec).toEqual(getKeyboardRangeSpec(25));
    expect(adapter.strategy).toBe('highlight-edge');
    expect(adapter.isInRange(60)).toBe(true);
    expect(adapter.isInRange(84)).toBe(true);
    expect(adapter.isInRange(59)).toBe(false);
    expect(adapter.isInRange(85)).toBe(false);
    expect(adapter.mapNote(60)).toEqual({
      originalMidi: 60,
      mappedMidi: 60,
      inRange: true,
      folded: false,
      octaveShift: 0,
      edge: null,
    });
    expect(adapter.mapNote(84)).toEqual({
      originalMidi: 84,
      mappedMidi: 84,
      inRange: true,
      folded: false,
      octaveShift: 0,
      edge: null,
    });
  });

  it('highlights the nearest edge for out-of-range notes', () => {
    expect(adapter.mapNote(48)).toEqual({
      originalMidi: 48,
      mappedMidi: 60,
      inRange: false,
      folded: false,
      octaveShift: 0,
      edge: 'low',
    });
    expect(adapter.mapNote(90)).toEqual({
      originalMidi: 90,
      mappedMidi: 84,
      inRange: false,
      folded: false,
      octaveShift: 0,
      edge: 'high',
    });
  });

  it('maps multiple notes while preserving order', () => {
    expect(adapter.mapNotes([48, 60, 90])).toEqual([
      {
        originalMidi: 48,
        mappedMidi: 60,
        inRange: false,
        folded: false,
        octaveShift: 0,
        edge: 'low',
      },
      {
        originalMidi: 60,
        mappedMidi: 60,
        inRange: true,
        folded: false,
        octaveShift: 0,
        edge: null,
      },
      {
        originalMidi: 90,
        mappedMidi: 84,
        inRange: false,
        folded: false,
        octaveShift: 0,
        edge: 'high',
      },
    ]);
  });
});

describe('keyboardRangeAdapter — octave-fold strategie', () => {
  const adapter = createKeyboardRangeAdapter(25, 'octave-fold');

  it('leaves in-range notes without folding', () => {
    expect(adapter.mapNote(65)).toEqual({
      originalMidi: 65,
      mappedMidi: 65,
      inRange: true,
      folded: false,
      octaveShift: 0,
      edge: null,
    });
  });

  it('folds low notes upward into the visible range by whole octaves', () => {
    expect(adapter.mapNote(48)).toEqual({
      originalMidi: 48,
      mappedMidi: 60,
      inRange: false,
      folded: true,
      octaveShift: 1,
      edge: null,
    });
    expect(adapter.mapNote(36)).toEqual({
      originalMidi: 36,
      mappedMidi: 60,
      inRange: false,
      folded: true,
      octaveShift: 2,
      edge: null,
    });
    expect(adapter.mapNote(59)).toEqual({
      originalMidi: 59,
      mappedMidi: 71,
      inRange: false,
      folded: true,
      octaveShift: 1,
      edge: null,
    });
    expect(adapter.mapNote(0)).toEqual({
      originalMidi: 0,
      mappedMidi: 60,
      inRange: false,
      folded: true,
      octaveShift: 5,
      edge: null,
    });
  });

  it('folds high notes downward into the visible range by whole octaves', () => {
    expect(adapter.mapNote(90)).toEqual({
      originalMidi: 90,
      mappedMidi: 78,
      inRange: false,
      folded: true,
      octaveShift: -1,
      edge: null,
    });
    expect(adapter.mapNote(108)).toEqual({
      originalMidi: 108,
      mappedMidi: 84,
      inRange: false,
      folded: true,
      octaveShift: -2,
      edge: null,
    });
    expect(adapter.mapNote(127)).toEqual({
      originalMidi: 127,
      mappedMidi: 79,
      inRange: false,
      folded: true,
      octaveShift: -4,
      edge: null,
    });
  });

  it('preserves pitch class for every folded MIDI note', () => {
    for (let midi = 0; midi <= 127; midi += 1) {
      const mapped = adapter.mapNote(midi);
      expect(mapped.mappedMidi).toBeGreaterThanOrEqual(60);
      expect(mapped.mappedMidi).toBeLessThanOrEqual(84);
      expect(mapped.mappedMidi % 12).toBe(midi % 12);
      if (mapped.inRange) {
        expect(mapped.folded).toBe(false);
        expect(mapped.octaveShift).toBe(0);
      } else {
        expect(mapped.folded).toBe(true);
        expect(mapped.octaveShift).not.toBe(0);
      }
    }
  });

  it('folds relative to the selected keyboard range', () => {
    const fullAdapter = createKeyboardRangeAdapter(88, 'octave-fold');
    expect(fullAdapter.mapNote(21).inRange).toBe(true);
    expect(fullAdapter.mapNote(108).inRange).toBe(true);
    expect(fullAdapter.mapNote(20)).toEqual({
      originalMidi: 20,
      mappedMidi: 32,
      inRange: false,
      folded: true,
      octaveShift: 1,
      edge: null,
    });
    expect(fullAdapter.mapNote(109)).toEqual({
      originalMidi: 109,
      mappedMidi: 97,
      inRange: false,
      folded: true,
      octaveShift: -1,
      edge: null,
    });
  });

  it('rejects invalid MIDI notes fail-fast', () => {
    expect(() => adapter.mapNote(-1)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => adapter.mapNote(128)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => adapter.mapNote(60.5)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => adapter.mapNote(Number.NaN)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => adapter.mapNotes([60, 128])).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => adapter.isInRange(129)).toThrow(/Neplatné MIDI číslo noty/);
  });
});
