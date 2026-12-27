import { MidiNoteSchema } from '../audio/schemas/soundPreset.schema';
import { GrandStaffOptionsSchema } from './schemas/notation.schema';
import type {
  AccidentalPreference,
  GrandStaffOptions,
  KeySignature,
} from './schemas/notation.schema';

export const MIN_STAFF_MIDI = 21;
export const MAX_STAFF_MIDI = 108;
export const OTTAVA_ALTA_MIN_MIDI = 96;
export const OTTAVA_BASSA_THRESHOLD_MIDI = 36;

export type StaffClef = 'treble' | 'bass';
export type NoteLetter = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';
export type NoteAccidental = '#' | 'b' | null;
export type DisplayAccidental = '#' | 'b' | 'n' | null;
export type OttavaMark = '8va' | '8vb' | null;

export interface MappedStaffNote {
  midi: number;
  clef: StaffClef;
  letter: NoteLetter;
  accidental: NoteAccidental;
  octave: number;
  writtenMidi: number;
  ottava: OttavaMark;
  vexKey: string;
  pitchName: string;
  displayAccidental: DisplayAccidental;
  isDiatonic: boolean;
}

export interface GrandStaffMapping {
  trebleNotes: MappedStaffNote[];
  bassNotes: MappedStaffNote[];
  needsOttavaAlta: boolean;
  needsOttavaBassa: boolean;
  fingerprint: string;
}

interface ScaleSpelling {
  letter: NoteLetter;
  accidental: NoteAccidental;
  pitchClass: number;
}

interface KeyDefinition {
  spellingByPitchClass: Partial<Record<number, ScaleSpelling>>;
  keySignature: Partial<Record<NoteLetter, NoteAccidental>>;
  autoSpelling: 'sharp' | 'flat';
}

interface ResolvedSpelling {
  letter: NoteLetter;
  accidental: NoteAccidental;
  isDiatonic: boolean;
}

type KeyMode = 'major' | 'minor';

const LETTER_ORDER: readonly NoteLetter[] = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];

const NATURAL_PITCH_CLASS: Record<NoteLetter, number> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

const MAJOR_INTERVALS: readonly number[] = [0, 2, 4, 5, 7, 9, 11];
const MINOR_INTERVALS: readonly number[] = [0, 2, 3, 5, 7, 8, 10];

const SHARP_SPELLINGS: readonly ScaleSpelling[] = [
  { pitchClass: 0, letter: 'c', accidental: null },
  { pitchClass: 1, letter: 'c', accidental: '#' },
  { pitchClass: 2, letter: 'd', accidental: null },
  { pitchClass: 3, letter: 'd', accidental: '#' },
  { pitchClass: 4, letter: 'e', accidental: null },
  { pitchClass: 5, letter: 'f', accidental: null },
  { pitchClass: 6, letter: 'f', accidental: '#' },
  { pitchClass: 7, letter: 'g', accidental: null },
  { pitchClass: 8, letter: 'g', accidental: '#' },
  { pitchClass: 9, letter: 'a', accidental: null },
  { pitchClass: 10, letter: 'a', accidental: '#' },
  { pitchClass: 11, letter: 'b', accidental: null },
];

const FLAT_SPELLINGS: readonly ScaleSpelling[] = [
  { pitchClass: 0, letter: 'c', accidental: null },
  { pitchClass: 1, letter: 'd', accidental: 'b' },
  { pitchClass: 2, letter: 'd', accidental: null },
  { pitchClass: 3, letter: 'e', accidental: 'b' },
  { pitchClass: 4, letter: 'e', accidental: null },
  { pitchClass: 5, letter: 'f', accidental: null },
  { pitchClass: 6, letter: 'g', accidental: 'b' },
  { pitchClass: 7, letter: 'g', accidental: null },
  { pitchClass: 8, letter: 'a', accidental: 'b' },
  { pitchClass: 9, letter: 'a', accidental: null },
  { pitchClass: 10, letter: 'b', accidental: 'b' },
  { pitchClass: 11, letter: 'b', accidental: null },
];

function normalizePitchClass(value: number): number {
  return ((value % 12) + 12) % 12;
}

function accidentalDelta(accidental: NoteAccidental): number {
  if (accidental === '#') {
    return 1;
  }
  if (accidental === 'b') {
    return -1;
  }
  return 0;
}

function defineKey(
  tonicLetter: NoteLetter,
  tonicAccidental: NoteAccidental,
  mode: KeyMode,
): KeyDefinition {
  const tonicPitchClass = normalizePitchClass(
    NATURAL_PITCH_CLASS[tonicLetter] + accidentalDelta(tonicAccidental),
  );
  const intervals = mode === 'major' ? MAJOR_INTERVALS : MINOR_INTERVALS;
  const startLetterIndex = LETTER_ORDER.indexOf(tonicLetter);
  const spellingByPitchClass: Partial<Record<number, ScaleSpelling>> = {};
  const keySignature: Partial<Record<NoteLetter, NoteAccidental>> = {};
  let hasFlat = false;

  for (let degree = 0; degree < intervals.length; degree += 1) {
    const letter = LETTER_ORDER[(startLetterIndex + degree) % LETTER_ORDER.length];
    const naturalPitchClass = NATURAL_PITCH_CLASS[letter];
    const targetPitchClass = normalizePitchClass(tonicPitchClass + intervals[degree]);
    const diff = normalizePitchClass(targetPitchClass - naturalPitchClass);

    let accidental: NoteAccidental;
    if (diff === 0) {
      accidental = null;
    } else if (diff === 1) {
      accidental = '#';
    } else if (diff === 11) {
      accidental = 'b';
    } else {
      throw new Error(`Nepodporovaný interval tóniny: ${diff}`);
    }

    spellingByPitchClass[targetPitchClass] = {
      pitchClass: targetPitchClass,
      letter,
      accidental,
    };

    if (accidental !== null) {
      keySignature[letter] = accidental;
    }
    if (accidental === 'b') {
      hasFlat = true;
    }
  }

  return {
    spellingByPitchClass,
    keySignature,
    autoSpelling: hasFlat ? 'flat' : 'sharp',
  };
}

const KEY_DEFINITIONS: Record<KeySignature, KeyDefinition> = {
  C: defineKey('c', null, 'major'),
  G: defineKey('g', null, 'major'),
  D: defineKey('d', null, 'major'),
  A: defineKey('a', null, 'major'),
  E: defineKey('e', null, 'major'),
  B: defineKey('b', null, 'major'),
  'F#': defineKey('f', '#', 'major'),
  F: defineKey('f', null, 'major'),
  Bb: defineKey('b', 'b', 'major'),
  Eb: defineKey('e', 'b', 'major'),
  Ab: defineKey('a', 'b', 'major'),
  Db: defineKey('d', 'b', 'major'),
  Gb: defineKey('g', 'b', 'major'),
  Am: defineKey('a', null, 'minor'),
  Em: defineKey('e', null, 'minor'),
  Bm: defineKey('b', null, 'minor'),
  Dm: defineKey('d', null, 'minor'),
  Gm: defineKey('g', null, 'minor'),
  Cm: defineKey('c', null, 'minor'),
};

function assertPianoMidi(midi: number): number {
  const parsedMidi = MidiNoteSchema.parse(midi);
  if (parsedMidi < MIN_STAFF_MIDI || parsedMidi > MAX_STAFF_MIDI) {
    throw new RangeError(
      `MIDI ${parsedMidi} je mimo podporovaný klavírní rozsah ${MIN_STAFF_MIDI}–${MAX_STAFF_MIDI}`,
    );
  }
  return parsedMidi;
}

function resolveSpelling(
  pitchClass: number,
  keyDefinition: KeyDefinition,
  preference: AccidentalPreference,
): ResolvedSpelling {
  const diatonic = keyDefinition.spellingByPitchClass[pitchClass];
  if (diatonic !== undefined) {
    return {
      letter: diatonic.letter,
      accidental: diatonic.accidental,
      isDiatonic: true,
    };
  }

  const useFlats =
    preference === 'flat' ||
    (preference === 'auto' && keyDefinition.autoSpelling === 'flat');
  const chromatic = (useFlats ? FLAT_SPELLINGS : SHARP_SPELLINGS)[pitchClass];

  return {
    letter: chromatic.letter,
    accidental: chromatic.accidental,
    isDiatonic: false,
  };
}

function computeOctave(
  writtenMidi: number,
  letter: NoteLetter,
  accidental: NoteAccidental,
): number {
  const naturalPitchClass = NATURAL_PITCH_CLASS[letter];
  return Math.floor((writtenMidi - naturalPitchClass - accidentalDelta(accidental)) / 12) - 1;
}

function detectOttavaMarker(midi: number): OttavaMark {
  if (midi >= OTTAVA_ALTA_MIN_MIDI) {
    return '8va';
  }
  if (midi < OTTAVA_BASSA_THRESHOLD_MIDI) {
    return '8vb';
  }
  return null;
}

function mapValidatedMidiNote(midi: number, options: GrandStaffOptions): MappedStaffNote {
  const clef: StaffClef = midi >= options.splitMidi ? 'treble' : 'bass';
  const detectedOttava = detectOttavaMarker(midi);
  const ottava = options.showOctaveBrackets ? detectedOttava : null;
  const writtenMidi =
    ottava === '8va' ? midi - 12 : ottava === '8vb' ? midi + 12 : midi;
  const keyDefinition = KEY_DEFINITIONS[options.keySignature];
  const spelling = resolveSpelling(
    normalizePitchClass(writtenMidi),
    keyDefinition,
    options.accidentalPreference,
  );
  const octave = computeOctave(writtenMidi, spelling.letter, spelling.accidental);
  const keySignatureEntry = keyDefinition.keySignature[spelling.letter];
  const keySignatureAccidental: NoteAccidental =
    keySignatureEntry === undefined ? null : keySignatureEntry;

  let displayAccidental: DisplayAccidental;
  if (spelling.accidental === keySignatureAccidental) {
    displayAccidental = null;
  } else if (spelling.accidental === null) {
    displayAccidental = 'n';
  } else {
    displayAccidental = spelling.accidental;
  }

  const accidentalSuffix = spelling.accidental === null ? '' : spelling.accidental;

  return {
    midi,
    clef,
    letter: spelling.letter,
    accidental: spelling.accidental,
    octave,
    writtenMidi,
    ottava,
    vexKey: `${spelling.letter}${accidentalSuffix}/${octave}`,
    pitchName: `${spelling.letter.toUpperCase()}${accidentalSuffix}${octave}`,
    displayAccidental,
    isDiatonic: spelling.isDiatonic,
  };
}

function buildFingerprint(
  validatedMidi: readonly number[],
  options: GrandStaffOptions,
): string {
  const sortedMidi = [...validatedMidi].sort((left, right) => left - right);
  return [
    'grand-staff-v1',
    sortedMidi.join(','),
    options.keySignature,
    options.accidentalPreference,
    String(options.splitMidi),
    options.showOctaveBrackets ? 'brackets' : 'no-brackets',
    options.theme,
  ].join('|');
}

export function detectOttavaForMidi(midi: number): OttavaMark {
  return detectOttavaMarker(assertPianoMidi(midi));
}

export function resolveStaffClef(midi: number, splitMidi: number): StaffClef {
  return assertPianoMidi(midi) >= splitMidi ? 'treble' : 'bass';
}

export function mapMidiToStaffNote(
  midi: number,
  options: Partial<GrandStaffOptions> = {},
): MappedStaffNote {
  const resolvedOptions = GrandStaffOptionsSchema.parse(options);
  return mapValidatedMidiNote(assertPianoMidi(midi), resolvedOptions);
}

export function mapMidiNotesToGrandStaff(
  midiNotes: readonly number[],
  options: Partial<GrandStaffOptions> = {},
): GrandStaffMapping {
  const resolvedOptions = GrandStaffOptionsSchema.parse(options);
  const validatedMidi = midiNotes.map(assertPianoMidi);
  const mappedNotes = validatedMidi.map((midi) => mapValidatedMidiNote(midi, resolvedOptions));
  const trebleNotes = mappedNotes
    .filter((note) => note.clef === 'treble')
    .sort((left, right) => left.midi - right.midi);
  const bassNotes = mappedNotes
    .filter((note) => note.clef === 'bass')
    .sort((left, right) => left.midi - right.midi);

  return {
    trebleNotes,
    bassNotes,
    needsOttavaAlta: mappedNotes.some((note) => note.ottava === '8va'),
    needsOttavaBassa: mappedNotes.some((note) => note.ottava === '8vb'),
    fingerprint: buildFingerprint(validatedMidi, resolvedOptions),
  };
}

export function createGrandStaffFingerprint(
  midiNotes: readonly number[],
  options: Partial<GrandStaffOptions> = {},
): string {
  const resolvedOptions = GrandStaffOptionsSchema.parse(options);
  const validatedMidi = midiNotes.map(assertPianoMidi);
  return buildFingerprint(validatedMidi, resolvedOptions);
}
