import { describe, expect, it } from 'vitest';
import {
  AUTO_PITCH_CLASSES,
  FLAT_PITCH_CLASSES,
  MIDI_NOTE_NAMES,
  SHARP_PITCH_CLASSES,
  getKeyPositionInOctave,
  getPitchClassesForPreference,
  getWhiteKeyIndex,
  isBlackKey,
  midiToNoteName,
  midiToPitchClass,
  respellChordName,
  respellPitchClass,
} from './notes';

describe('notes utils', () => {
  it('defines 12 chromatic note names', () => {
    expect(MIDI_NOTE_NAMES).toHaveLength(12);
    expect(MIDI_NOTE_NAMES[0]).toBe('C');
    expect(MIDI_NOTE_NAMES[11]).toBe('B');
    expect(getPitchClassesForPreference('sharp')).toBe(SHARP_PITCH_CLASSES);
    expect(getPitchClassesForPreference('flat')).toBe(FLAT_PITCH_CLASSES);
    expect(getPitchClassesForPreference('auto')).toBe(AUTO_PITCH_CLASSES);
  });

  it('converts MIDI numbers to scientific pitch notation according to accidental preference', () => {
    expect(midiToNoteName(21)).toBe('A0');
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(108)).toBe('C8');
    expect(midiToNoteName(61)).toBe('C#4');

    expect(midiToPitchClass(61, 'auto')).toBe('C#');
    expect(midiToPitchClass(63, 'auto')).toBe('Eb');
    expect(midiToPitchClass(66, 'auto')).toBe('F#');
    expect(midiToPitchClass(68, 'auto')).toBe('Ab');
    expect(midiToPitchClass(70, 'auto')).toBe('Bb');

    expect(midiToNoteName(61, 'flat')).toBe('Db4');
    expect(midiToNoteName(63, 'sharp')).toBe('D#4');
    expect(midiToNoteName(70, 'auto')).toBe('Bb4');
  });

  it('respells pitch classes and chord names consistently', () => {
    expect(respellPitchClass('Db', 'auto')).toBe('C#');
    expect(respellPitchClass('Db', 'sharp')).toBe('C#');
    expect(respellPitchClass('C#', 'flat')).toBe('Db');
    expect(respellPitchClass('A#', 'auto')).toBe('Bb');
    expect(respellPitchClass('Fb', 'sharp')).toBe('E');
    expect(respellPitchClass('E#', 'flat')).toBe('F');
    expect(respellPitchClass('Cb', 'sharp')).toBe('B');
    expect(respellPitchClass('B#', 'flat')).toBe('C');
    expect(respellPitchClass('H', 'auto')).toBe('H');

    expect(respellChordName('Dbdim', 'auto')).toBe('C#dim');
    expect(respellChordName('Dbdim', 'sharp')).toBe('C#dim');
    expect(respellChordName('C#dim', 'flat')).toBe('Dbdim');
    expect(respellChordName('A#7/D#', 'auto')).toBe('Bb7/Eb');
  });

  it('identifies black and white keys accurately', () => {
    expect(isBlackKey(60)).toBe(false); // C4
    expect(isBlackKey(61)).toBe(true); // C#4
    expect(isBlackKey(62)).toBe(false); // D4
    expect(isBlackKey(63)).toBe(true); // D#4
    expect(isBlackKey(64)).toBe(false); // E4
    expect(isBlackKey(65)).toBe(false); // F4
    expect(isBlackKey(66)).toBe(true); // F#4
    expect(isBlackKey(68)).toBe(true); // G#4
    expect(isBlackKey(70)).toBe(true); // A#4
    expect(isBlackKey(71)).toBe(false); // B4
  });

  it('returns key position in octave (0-11)', () => {
    expect(getKeyPositionInOctave(60)).toBe(0);
    expect(getKeyPositionInOctave(64)).toBe(4);
    expect(getKeyPositionInOctave(71)).toBe(11);
  });

  it('maps white keys to indices 0-6 and black keys to -1', () => {
    expect(getWhiteKeyIndex(60)).toBe(0); // C
    expect(getWhiteKeyIndex(62)).toBe(1); // D
    expect(getWhiteKeyIndex(64)).toBe(2); // E
    expect(getWhiteKeyIndex(65)).toBe(3); // F
    expect(getWhiteKeyIndex(67)).toBe(4); // G
    expect(getWhiteKeyIndex(69)).toBe(5); // A
    expect(getWhiteKeyIndex(71)).toBe(6); // B
    expect(getWhiteKeyIndex(61)).toBe(-1); // C#
  });
});
