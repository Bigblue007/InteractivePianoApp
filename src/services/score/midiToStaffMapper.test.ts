import { describe, expect, it } from 'vitest';
import {
  MAX_MUSICXML_FILE_BYTES,
  GrandStaffOptionsSchema,
  KeySignatureSchema,
  NotationDocumentSchema,
  ScoreCursorSnapshotSchema,
} from './schemas/notation.schema';
import {
  MAX_STAFF_MIDI,
  MIN_STAFF_MIDI,
  createGrandStaffFingerprint,
  detectOttavaForMidi,
  mapMidiNotesToGrandStaff,
  mapMidiToStaffNote,
  resolveStaffClef,
} from './midiToStaffMapper';

describe('notation.schema', () => {
  it('applies default grand staff options', () => {
    expect(GrandStaffOptionsSchema.parse({})).toEqual({
      splitMidi: 60,
      keySignature: 'C',
      accidentalPreference: 'auto',
      showOctaveBrackets: true,
      theme: 'light',
    });
  });

  it('rejects invalid grand staff options', () => {
    expect(GrandStaffOptionsSchema.safeParse({ splitMidi: 35 }).success).toBe(false);
    expect(GrandStaffOptionsSchema.safeParse({ splitMidi: 85 }).success).toBe(false);
    expect(GrandStaffOptionsSchema.safeParse({ splitMidi: 60.5 }).success).toBe(false);
    expect(GrandStaffOptionsSchema.safeParse({ keySignature: 'C#' }).success).toBe(false);
    expect(GrandStaffOptionsSchema.safeParse({ accidentalPreference: 'natural' }).success).toBe(
      false,
    );
    expect(GrandStaffOptionsSchema.safeParse({ theme: 'blue' }).success).toBe(false);
  });

  it('validates notation documents and cursor snapshots', () => {
    const document = {
      id: 'demo-prelude-c',
      title: 'Demo Prelude in C',
      composer: 'Public Domain',
      format: 'musicxml',
      fileName: 'demo-prelude-c.musicxml',
      sizeBytes: 8192,
    };

    expect(NotationDocumentSchema.safeParse(document).success).toBe(true);
    expect(
      NotationDocumentSchema.safeParse({ ...document, format: 'mxlx' }).success,
    ).toBe(false);
    expect(
      NotationDocumentSchema.safeParse({
        ...document,
        sizeBytes: MAX_MUSICXML_FILE_BYTES + 1,
      }).success,
    ).toBe(false);

    const snapshot = {
      measureIndex: 0,
      stepIndex: 0,
      isEndReached: false,
      notesUnderCursor: [60, 64, 67],
      trebleNotes: [60, 64, 67],
      bassNotes: [],
    };
    expect(ScoreCursorSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(
      ScoreCursorSnapshotSchema.safeParse({
        ...snapshot,
        notesUnderCursor: [128],
      }).success,
    ).toBe(false);
  });
});

describe('midiToStaffMapper range and clefs', () => {
  it('maps every MIDI note in the supported piano range 21–108', () => {
    for (let midi = MIN_STAFF_MIDI; midi <= MAX_STAFF_MIDI; midi += 1) {
      const mapped = mapMidiToStaffNote(midi);
      expect(mapped.midi).toBe(midi);
      expect(mapped.vexKey).toMatch(/^[a-g][#b]?\/[0-9]+$/);
      expect(mapped.pitchName).toMatch(/^[A-G][#b]?[0-9]+$/);
    }
  });

  it('rejects MIDI values outside 21–108 or non-integers', () => {
    expect(() => mapMidiToStaffNote(MIN_STAFF_MIDI - 1)).toThrow(RangeError);
    expect(() => mapMidiToStaffNote(MAX_STAFF_MIDI + 1)).toThrow(RangeError);
    expect(() => mapMidiToStaffNote(60.5)).toThrow();
    expect(() => mapMidiToStaffNote(128)).toThrow();
  });

  it('splits notes at the default C4 boundary and supports a custom split point', () => {
    expect(resolveStaffClef(59, 60)).toBe('bass');
    expect(resolveStaffClef(60, 60)).toBe('treble');
    expect(resolveStaffClef(60, 72)).toBe('bass');
    expect(resolveStaffClef(72, 72)).toBe('treble');

    const defaultMapping = mapMidiNotesToGrandStaff([72, 48, 60, 59]);
    expect(defaultMapping.bassNotes.map((note) => note.midi)).toEqual([48, 59]);
    expect(defaultMapping.trebleNotes.map((note) => note.midi)).toEqual([60, 72]);

    const highSplit = mapMidiNotesToGrandStaff([72, 48, 60, 71], { splitMidi: 72 });
    expect(highSplit.bassNotes.map((note) => note.midi)).toEqual([48, 60, 71]);
    expect(highSplit.trebleNotes.map((note) => note.midi)).toEqual([72]);
  });

  it('does not mutate the input array', () => {
    const input = [67, 60, 64];
    mapMidiNotesToGrandStaff(input);
    createGrandStaffFingerprint(input);
    expect(input).toEqual([67, 60, 64]);
  });
});

describe('midiToStaffMapper accidentals and key signatures', () => {
  it('spells notes in C major with sharp/flat enharmonic preference', () => {
    const c4 = mapMidiToStaffNote(60, { keySignature: 'C' });
    expect(c4).toMatchObject({
      letter: 'c',
      accidental: null,
      octave: 4,
      vexKey: 'c/4',
      pitchName: 'C4',
      displayAccidental: null,
      isDiatonic: true,
    });

    const cSharpAuto = mapMidiToStaffNote(61, {
      keySignature: 'C',
      accidentalPreference: 'auto',
    });
    expect(cSharpAuto).toMatchObject({
      letter: 'c',
      accidental: '#',
      vexKey: 'c#/4',
      displayAccidental: '#',
      isDiatonic: false,
    });

    expect(mapMidiToStaffNote(61, { keySignature: 'C', accidentalPreference: 'sharp' })).toMatchObject({
      vexKey: 'c#/4',
      pitchName: 'C#4',
    });
    expect(mapMidiToStaffNote(61, { keySignature: 'C', accidentalPreference: 'flat' })).toMatchObject({
      letter: 'd',
      accidental: 'b',
      vexKey: 'db/4',
      pitchName: 'Db4',
      displayAccidental: 'b',
    });

    expect(mapMidiToStaffNote(70, { keySignature: 'C', accidentalPreference: 'sharp' })).toMatchObject({
      vexKey: 'a#/4',
      pitchName: 'A#4',
    });
    expect(mapMidiToStaffNote(70, { keySignature: 'C', accidentalPreference: 'flat' })).toMatchObject({
      vexKey: 'bb/4',
      pitchName: 'Bb4',
      displayAccidental: 'b',
    });
    expect(mapMidiToStaffNote(66, { keySignature: 'C', accidentalPreference: 'flat' })).toMatchObject({
      vexKey: 'gb/4',
      pitchName: 'Gb4',
    });
  });

  it('uses key signature accidentals without redundant display accidentals in sharp keys', () => {
    const fSharp = mapMidiToStaffNote(66, { keySignature: 'G' });
    expect(fSharp).toMatchObject({
      letter: 'f',
      accidental: '#',
      octave: 4,
      vexKey: 'f#/4',
      pitchName: 'F#4',
      displayAccidental: null,
      isDiatonic: true,
    });

    const fNatural = mapMidiToStaffNote(65, { keySignature: 'G' });
    expect(fNatural).toMatchObject({
      letter: 'f',
      accidental: null,
      octave: 4,
      vexKey: 'f/4',
      pitchName: 'F4',
      displayAccidental: 'n',
      isDiatonic: false,
    });

    const cSharp = mapMidiToStaffNote(61, { keySignature: 'D' });
    expect(cSharp).toMatchObject({
      vexKey: 'c#/4',
      displayAccidental: null,
      isDiatonic: true,
    });

    const dSharp = mapMidiToStaffNote(63, { keySignature: 'D' });
    expect(dSharp).toMatchObject({
      letter: 'd',
      accidental: '#',
      vexKey: 'd#/4',
      displayAccidental: '#',
      isDiatonic: false,
    });
    expect(mapMidiToStaffNote(63, { keySignature: 'D', accidentalPreference: 'flat' })).toMatchObject({
      letter: 'e',
      accidental: 'b',
      vexKey: 'eb/4',
      pitchName: 'Eb4',
      displayAccidental: 'b',
    });
  });

  it('uses key signature accidentals without redundant display accidentals in flat keys', () => {
    const bb = mapMidiToStaffNote(70, { keySignature: 'F' });
    expect(bb).toMatchObject({
      letter: 'b',
      accidental: 'b',
      octave: 4,
      vexKey: 'bb/4',
      pitchName: 'Bb4',
      displayAccidental: null,
      isDiatonic: true,
    });

    const bNatural = mapMidiToStaffNote(71, { keySignature: 'F' });
    expect(bNatural).toMatchObject({
      letter: 'b',
      accidental: null,
      vexKey: 'b/4',
      pitchName: 'B4',
      displayAccidental: 'n',
      isDiatonic: false,
    });

    expect(mapMidiToStaffNote(66, { keySignature: 'F', accidentalPreference: 'auto' })).toMatchObject({
      letter: 'g',
      accidental: 'b',
      vexKey: 'gb/4',
      displayAccidental: 'b',
    });
    expect(mapMidiToStaffNote(66, { keySignature: 'F', accidentalPreference: 'sharp' })).toMatchObject({
      letter: 'f',
      accidental: '#',
      vexKey: 'f#/4',
      displayAccidental: '#',
    });

    expect(mapMidiToStaffNote(70, { keySignature: 'Bb' })).toMatchObject({
      vexKey: 'bb/4',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(63, { keySignature: 'Eb' })).toMatchObject({
      vexKey: 'eb/4',
      displayAccidental: null,
      isDiatonic: true,
    });
  });

  it('handles E# and Cb key spellings with correct octaves', () => {
    const eSharp = mapMidiToStaffNote(65, { keySignature: 'F#' });
    expect(eSharp).toMatchObject({
      letter: 'e',
      accidental: '#',
      octave: 4,
      vexKey: 'e#/4',
      pitchName: 'E#4',
      displayAccidental: null,
      isDiatonic: true,
    });

    const eNatural = mapMidiToStaffNote(64, { keySignature: 'F#' });
    expect(eNatural).toMatchObject({
      letter: 'e',
      accidental: null,
      octave: 4,
      vexKey: 'e/4',
      pitchName: 'E4',
      displayAccidental: 'n',
      isDiatonic: false,
    });

    const cFlat = mapMidiToStaffNote(59, { keySignature: 'Gb' });
    expect(cFlat).toMatchObject({
      letter: 'c',
      accidental: 'b',
      octave: 4,
      vexKey: 'cb/4',
      pitchName: 'Cb4',
      displayAccidental: null,
      isDiatonic: true,
    });

    const cNaturalInGb = mapMidiToStaffNote(60, { keySignature: 'Gb' });
    expect(cNaturalInGb).toMatchObject({
      letter: 'c',
      accidental: null,
      octave: 4,
      vexKey: 'c/4',
      pitchName: 'C4',
      displayAccidental: 'n',
      isDiatonic: false,
    });
  });

  it('supports natural minor key signatures', () => {
    expect(mapMidiToStaffNote(57, { keySignature: 'Am' })).toMatchObject({
      letter: 'a',
      vexKey: 'a/3',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(68, { keySignature: 'Am' })).toMatchObject({
      letter: 'g',
      accidental: '#',
      vexKey: 'g#/4',
      displayAccidental: '#',
      isDiatonic: false,
    });

    expect(mapMidiToStaffNote(70, { keySignature: 'Dm' })).toMatchObject({
      vexKey: 'bb/4',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(61, { keySignature: 'Dm' })).toMatchObject({
      vexKey: 'db/4',
      pitchName: 'Db4',
      displayAccidental: 'b',
      isDiatonic: false,
    });
    expect(mapMidiToStaffNote(61, { keySignature: 'Dm', accidentalPreference: 'sharp' })).toMatchObject({
      vexKey: 'c#/4',
      pitchName: 'C#4',
    });

    expect(mapMidiToStaffNote(63, { keySignature: 'Cm' })).toMatchObject({
      vexKey: 'eb/4',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(68, { keySignature: 'Cm' })).toMatchObject({
      vexKey: 'ab/4',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(70, { keySignature: 'Gm' })).toMatchObject({
      vexKey: 'bb/4',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(66, { keySignature: 'Em' })).toMatchObject({
      vexKey: 'f#/4',
      displayAccidental: null,
      isDiatonic: true,
    });
    expect(mapMidiToStaffNote(61, { keySignature: 'Bm' })).toMatchObject({
      vexKey: 'c#/4',
      displayAccidental: null,
      isDiatonic: true,
    });
  });

  it('maps every supported key signature without errors across the piano range', () => {
    for (const keySignature of KeySignatureSchema.options) {
      for (let midi = MIN_STAFF_MIDI; midi <= MAX_STAFF_MIDI; midi += 1) {
        const mapped = mapMidiToStaffNote(midi, { keySignature });
        expect(mapped.vexKey).toMatch(/^[a-g][#b]?\/[0-9]+$/);
        expect([null, '#', 'b', 'n']).toContain(mapped.displayAccidental);
      }
    }
  });
});

describe('midiToStaffMapper octave brackets', () => {
  it('detects 8va at MIDI >= 96 and 8vb at MIDI < 36', () => {
    expect(detectOttavaForMidi(21)).toBe('8vb');
    expect(detectOttavaForMidi(35)).toBe('8vb');
    expect(detectOttavaForMidi(36)).toBeNull();
    expect(detectOttavaForMidi(95)).toBeNull();
    expect(detectOttavaForMidi(96)).toBe('8va');
    expect(detectOttavaForMidi(108)).toBe('8va');
    expect(() => detectOttavaForMidi(20)).toThrow(RangeError);
    expect(() => detectOttavaForMidi(109)).toThrow(RangeError);
  });

  it('writes 8va notes an octave lower and 8vb notes an octave higher', () => {
    const low = mapMidiToStaffNote(21);
    expect(low).toMatchObject({
      clef: 'bass',
      midi: 21,
      writtenMidi: 33,
      ottava: '8vb',
      letter: 'a',
      octave: 1,
      vexKey: 'a/1',
      pitchName: 'A1',
    });

    const edgeBass = mapMidiToStaffNote(36);
    expect(edgeBass).toMatchObject({
      midi: 36,
      writtenMidi: 36,
      ottava: null,
      vexKey: 'c/2',
      pitchName: 'C2',
    });

    const edgeTreble = mapMidiToStaffNote(95);
    expect(edgeTreble).toMatchObject({
      midi: 95,
      writtenMidi: 95,
      ottava: null,
      vexKey: 'b/6',
      pitchName: 'B6',
    });

    const high = mapMidiToStaffNote(96);
    expect(high).toMatchObject({
      clef: 'treble',
      midi: 96,
      writtenMidi: 84,
      ottava: '8va',
      letter: 'c',
      octave: 6,
      vexKey: 'c/6',
      pitchName: 'C6',
    });

    const top = mapMidiToStaffNote(108);
    expect(top).toMatchObject({
      midi: 108,
      writtenMidi: 96,
      ottava: '8va',
      vexKey: 'c/7',
      pitchName: 'C7',
    });
  });

  it('disables octave shifts when showOctaveBrackets is false', () => {
    const low = mapMidiToStaffNote(21, { showOctaveBrackets: false });
    expect(low).toMatchObject({
      midi: 21,
      writtenMidi: 21,
      ottava: null,
      letter: 'a',
      octave: 0,
      vexKey: 'a/0',
      pitchName: 'A0',
    });

    const high = mapMidiToStaffNote(108, { showOctaveBrackets: false });
    expect(high).toMatchObject({
      midi: 108,
      writtenMidi: 108,
      ottava: null,
      vexKey: 'c/8',
      pitchName: 'C8',
    });

    const mapping = mapMidiNotesToGrandStaff([21, 60, 108], { showOctaveBrackets: false });
    expect(mapping.needsOttavaAlta).toBe(false);
    expect(mapping.needsOttavaBassa).toBe(false);
  });

  it('reports aggregate octave bracket flags for mapped chords', () => {
    const mapping = mapMidiNotesToGrandStaff([21, 60, 108]);
    expect(mapping.needsOttavaAlta).toBe(true);
    expect(mapping.needsOttavaBassa).toBe(true);
    expect(mapping.bassNotes[0]).toMatchObject({ midi: 21, ottava: '8vb' });
    expect(mapping.trebleNotes[1]).toMatchObject({ midi: 108, ottava: '8va' });

    const middle = mapMidiNotesToGrandStaff([48, 60, 72]);
    expect(middle.needsOttavaAlta).toBe(false);
    expect(middle.needsOttavaBassa).toBe(false);
  });
});

describe('midiToStaffMapper dirty-check fingerprint', () => {
  it('is deterministic and equals the mapping fingerprint', () => {
    const options = { keySignature: 'D' as const, accidentalPreference: 'flat' as const };
    const first = createGrandStaffFingerprint([60, 64, 67], options);
    const second = createGrandStaffFingerprint([60, 64, 67], options);

    expect(first).toBe(second);
    expect(first.startsWith('grand-staff-v1|')).toBe(true);
    expect(mapMidiNotesToGrandStaff([60, 64, 67], options).fingerprint).toBe(first);
  });

  it('treats the same note set in a different order as the same fingerprint', () => {
    expect(createGrandStaffFingerprint([67, 60, 64])).toBe(
      createGrandStaffFingerprint([60, 64, 67]),
    );
  });

  it('normalizes partial options to their schema defaults', () => {
    const explicitDefaults = {
      splitMidi: 60,
      keySignature: 'C' as const,
      accidentalPreference: 'auto' as const,
      showOctaveBrackets: true,
      theme: 'light' as const,
    };

    expect(createGrandStaffFingerprint([60, 64])).toBe(
      createGrandStaffFingerprint([60, 64], explicitDefaults),
    );
  });

  it('changes when notes or rendering options change', () => {
    const base = createGrandStaffFingerprint([60, 64]);

    expect(createGrandStaffFingerprint([60, 64, 67])).not.toBe(base);
    expect(createGrandStaffFingerprint([60, 65])).not.toBe(base);
    expect(createGrandStaffFingerprint([60, 64], { keySignature: 'G' })).not.toBe(base);
    expect(createGrandStaffFingerprint([60, 64], { accidentalPreference: 'flat' })).not.toBe(base);
    expect(createGrandStaffFingerprint([60, 64], { splitMidi: 72 })).not.toBe(base);
    expect(createGrandStaffFingerprint([60, 64], { showOctaveBrackets: false })).not.toBe(base);
    expect(createGrandStaffFingerprint([60, 64], { theme: 'dark' })).not.toBe(base);
  });

  it('fails fast on unsupported MIDI notes and invalid options', () => {
    expect(() => createGrandStaffFingerprint([20])).toThrow(RangeError);
    expect(() => createGrandStaffFingerprint([109])).toThrow(RangeError);
    expect(() => createGrandStaffFingerprint([60], { splitMidi: 10 })).toThrow();
  });
});
