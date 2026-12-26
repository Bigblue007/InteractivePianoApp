import { isBlackKey } from '../visual/keyboardGeometry';
import {
  KeyboardRangePresetSchema,
  OutOfRangeStrategySchema,
  type KeyboardRangePreset,
  type OutOfRangeStrategy,
} from '../visual/schemas/visualConfig.schema';

export interface KeyboardRangeSpec {
  readonly preset: KeyboardRangePreset;
  readonly startMidi: number;
  readonly endMidi: number;
  readonly whiteKeyCount: number;
}

export type KeyboardRangeEdge = 'low' | 'high';

export interface AdaptedKeyboardNote {
  readonly originalMidi: number;
  readonly mappedMidi: number;
  readonly inRange: boolean;
  readonly folded: boolean;
  readonly octaveShift: number;
  readonly edge: KeyboardRangeEdge | null;
}

export interface KeyboardRangeAdapter {
  readonly spec: KeyboardRangeSpec;
  readonly strategy: OutOfRangeStrategy;
  isInRange(midi: number): boolean;
  mapNote(midi: number): AdaptedKeyboardNote;
  mapNotes(midis: readonly number[]): readonly AdaptedKeyboardNote[];
}

const RANGE_BOUNDS: Readonly<Record<KeyboardRangePreset, { startMidi: number; endMidi: number }>> = {
  88: { startMidi: 21, endMidi: 108 },
  61: { startMidi: 36, endMidi: 96 },
  49: { startMidi: 36, endMidi: 84 },
  25: { startMidi: 60, endMidi: 84 },
};

function countWhiteKeys(startMidi: number, endMidi: number): number {
  let count = 0;
  for (let midi = startMidi; midi <= endMidi; midi += 1) {
    if (!isBlackKey(midi)) {
      count += 1;
    }
  }
  return count;
}

function createRangeSpec(preset: KeyboardRangePreset): KeyboardRangeSpec {
  const bounds = RANGE_BOUNDS[preset];
  return {
    preset,
    startMidi: bounds.startMidi,
    endMidi: bounds.endMidi,
    whiteKeyCount: countWhiteKeys(bounds.startMidi, bounds.endMidi),
  };
}

export const KEYBOARD_RANGE_SPECS: Readonly<Record<KeyboardRangePreset, KeyboardRangeSpec>> = {
  25: createRangeSpec(25),
  49: createRangeSpec(49),
  61: createRangeSpec(61),
  88: createRangeSpec(88),
};

export function getKeyboardRangeSpec(preset: unknown): KeyboardRangeSpec {
  const parsedPreset = KeyboardRangePresetSchema.parse(preset);
  return KEYBOARD_RANGE_SPECS[parsedPreset];
}

function assertMidiNote(midi: number): void {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
    throw new RangeError(`Neplatné MIDI číslo noty: ${String(midi)} (povoleno 0..127)`);
  }
}

function createInRangeMapping(midi: number): AdaptedKeyboardNote {
  return {
    originalMidi: midi,
    mappedMidi: midi,
    inRange: true,
    folded: false,
    octaveShift: 0,
    edge: null,
  };
}

function foldNoteIntoSpec(
  midi: number,
  spec: KeyboardRangeSpec,
): { mappedMidi: number; octaveShift: number } {
  let octaveShift = 0;
  if (midi < spec.startMidi) {
    octaveShift = Math.ceil((spec.startMidi - midi) / 12);
  } else if (midi > spec.endMidi) {
    octaveShift = -Math.ceil((midi - spec.endMidi) / 12);
  }
  const mappedMidi = midi + octaveShift * 12;
  if (mappedMidi < spec.startMidi || mappedMidi > spec.endMidi) {
    throw new RangeError(
      `MIDI notu ${String(midi)} nelze složit do rozsahu ${String(spec.startMidi)}..${String(
        spec.endMidi,
      )} (výsledek ${String(mappedMidi)})`,
    );
  }
  return { mappedMidi, octaveShift };
}

function createRangeAdapter(
  spec: KeyboardRangeSpec,
  strategy: OutOfRangeStrategy,
): KeyboardRangeAdapter {
  const mapNote = (midi: number): AdaptedKeyboardNote => {
    assertMidiNote(midi);
    if (midi >= spec.startMidi && midi <= spec.endMidi) {
      return createInRangeMapping(midi);
    }
    if (strategy === 'highlight-edge') {
      const edge: KeyboardRangeEdge = midi < spec.startMidi ? 'low' : 'high';
      return {
        originalMidi: midi,
        mappedMidi: edge === 'low' ? spec.startMidi : spec.endMidi,
        inRange: false,
        folded: false,
        octaveShift: 0,
        edge,
      };
    }
    const folded = foldNoteIntoSpec(midi, spec);
    return {
      originalMidi: midi,
      mappedMidi: folded.mappedMidi,
      inRange: false,
      folded: true,
      octaveShift: folded.octaveShift,
      edge: null,
    };
  };

  return {
    spec,
    strategy,
    isInRange: (midi) => {
      assertMidiNote(midi);
      return midi >= spec.startMidi && midi <= spec.endMidi;
    },
    mapNote,
    mapNotes: (midis) => midis.map((midi) => mapNote(midi)),
  };
}

export function createKeyboardRangeAdapter(
  presetInput: unknown,
  strategyInput: unknown,
): KeyboardRangeAdapter {
  const preset = KeyboardRangePresetSchema.parse(presetInput);
  const strategy = OutOfRangeStrategySchema.parse(strategyInput);
  return createRangeAdapter(getKeyboardRangeSpec(preset), strategy);
}

export function detectKeyboardRangePreset(
  midiRange: readonly number[],
): KeyboardRangePreset | null {
  if (midiRange.length === 0) {
    return null;
  }
  let minMidi = 127;
  let maxMidi = 0;
  for (const midi of midiRange) {
    assertMidiNote(midi);
    minMidi = Math.min(minMidi, midi);
    maxMidi = Math.max(maxMidi, midi);
  }
  for (const preset of [25, 49, 61, 88] as const) {
    const spec = KEYBOARD_RANGE_SPECS[preset];
    if (minMidi >= spec.startMidi && maxMidi <= spec.endMidi) {
      return preset;
    }
  }
  return null;
}
