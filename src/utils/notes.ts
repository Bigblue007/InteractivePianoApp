import type { AccidentalPreference } from '../services/score/schemas/notation.schema';

/**
 * Pomocné funkce pro práci s notami, enharmonickým zápisem a MIDI
 */

export const SHARP_PITCH_CLASSES = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
] as const;

export const FLAT_PITCH_CLASSES = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
] as const;

export const AUTO_PITCH_CLASSES = [
  'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
] as const;

export const MIDI_NOTE_NAMES: readonly string[] = SHARP_PITCH_CLASSES;

const LETTER_TO_CHROMA: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function normalizeChroma(value: number): number {
  return ((value % 12) + 12) % 12;
}

export function getPitchClassesForPreference(
  preference: AccidentalPreference,
): readonly string[] {
  switch (preference) {
    case 'flat':
      return FLAT_PITCH_CLASSES;
    case 'auto':
      return AUTO_PITCH_CLASSES;
    case 'sharp':
      return SHARP_PITCH_CLASSES;
  }
}

export function midiToPitchClass(
  midi: number,
  preference: AccidentalPreference = 'sharp',
): string {
  const pitchClasses = getPitchClassesForPreference(preference);
  return pitchClasses[normalizeChroma(Math.round(midi))];
}

/**
 * Konvertuje MIDI číslo na název noty
 */
export function midiToNoteName(
  midi: number,
  preference: AccidentalPreference = 'sharp',
): string {
  const rounded = Math.round(midi);
  const octave = Math.floor(rounded / 12) - 1;
  const note = midiToPitchClass(rounded, preference);
  return `${note}${octave}`;
}

export function respellPitchClass(
  pitchClass: string,
  preference: AccidentalPreference,
): string {
  const match = pitchClass.match(/^([A-G])([#b]?)$/);
  if (!match) {
    return pitchClass;
  }
  const baseChroma = LETTER_TO_CHROMA[match[1]];
  if (baseChroma === undefined) {
    return pitchClass;
  }
  const accidentalShift = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const chroma = normalizeChroma(baseChroma + accidentalShift);
  return getPitchClassesForPreference(preference)[chroma];
}

export function respellChordName(
  chordName: string,
  preference: AccidentalPreference,
): string {
  const parts = chordName.split('/');
  const mainPart = parts[0];
  const rootMatch = mainPart.match(/^([A-G][#b]?)(.*)$/);
  const respelledMain = rootMatch
    ? `${respellPitchClass(rootMatch[1], preference)}${rootMatch[2]}`
    : mainPart;

  if (parts.length < 2) {
    return respelledMain;
  }

  const bassPart = parts[1];
  const respelledBass = respellPitchClass(bassPart, preference);
  return `${respelledMain}/${respelledBass}`;
}

/**
 * Zkontroluje, zda je nota černá klávesa
 */
export function isBlackKey(midi: number): boolean {
  const note = midi % 12;
  return [1, 3, 6, 8, 10].includes(note); // C#, D#, F#, G#, A#
}

/**
 * Získá pozici klávesy v oktávě (0-11)
 */
export function getKeyPositionInOctave(midi: number): number {
  return midi % 12;
}

/**
 * Získá počet bílých kláves před danou notou v oktávě
 */
export function getWhiteKeyIndex(midi: number): number {
  const note = midi % 12;
  const whiteKeyMap: Record<number, number> = {
    0: 0,  // C
    2: 1,  // D
    4: 2,  // E
    5: 3,  // F
    7: 4,  // G
    9: 5,  // A
    11: 6, // B
  };
  return whiteKeyMap[note] ?? -1;
}
