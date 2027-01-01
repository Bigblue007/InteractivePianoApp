import { MIDIBuilder } from 'spessasynth_core';
import { describe, expect, it } from 'vitest';
import { POPULAR_SONGS } from '../../data/popularSongs';
import {
  MAX_MIDI_FILE_BYTES,
  convertChordProgressionToNoteSequence,
  parseMidiToNoteSequence,
} from './midiSongParser';
import {
  NoteSequenceSchema,
  parseNoteSequence,
  parsePracticeHandFilter,
  parseSequenceNote,
} from './schemas/noteSequence.schema';

function buildTestMidi(): ArrayBuffer {
  const builder = new MIDIBuilder({
    format: 0,
    timeDivision: 480,
    initialTempo: 120,
    name: 'Practice Etude',
  });
  builder.noteOn(0, 0, 0, 60, 100);
  builder.noteOff(480, 0, 0, 60);
  builder.noteOn(480, 0, 0, 64, 90);
  builder.noteOff(960, 0, 0, 64);
  builder.noteOn(0, 0, 1, 48, 80);
  builder.noteOff(960, 0, 1, 48);
  builder.flush();
  return builder.writeMIDI();
}

describe('noteSequence.schema', () => {
  it('validates a sequence including the free-play-recording source', () => {
    const sequence = parseNoteSequence({
      schemaVersion: 1,
      id: 'rec-1',
      title: 'Nahrávka',
      source: 'free-play-recording',
      bpm: 120,
      durationSec: 1,
      minMidi: 60,
      maxMidi: 64,
      notes: [
        {
          id: 'n1',
          midi: 60,
          startSec: 0,
          durationSec: 0.5,
          velocity: 100,
          hand: 'right',
          channel: 0,
        },
        {
          id: 'n2',
          midi: 64,
          startSec: 0.5,
          durationSec: 0.5,
          velocity: 90,
          hand: 'right',
          channel: 0,
        },
      ],
    });

    expect(sequence.source).toBe('free-play-recording');
    expect(NoteSequenceSchema.safeParse(sequence).success).toBe(true);
    expect(parseSequenceNote(sequence.notes[0]).midi).toBe(60);
    expect(parsePracticeHandFilter('left')).toBe('left');
    expect(() => parsePracticeHandFilter('both-hands')).toThrow(/Neplatný filtr rukou:/);
  });

  it('rejects invalid sequences and notes fail-fast', () => {
    expect(() =>
      parseNoteSequence({
        schemaVersion: 2,
        id: 'x',
        title: 'X',
        source: 'builtin',
        bpm: 120,
        durationSec: 0,
        minMidi: 0,
        maxMidi: 0,
        notes: [],
      }),
    ).toThrow(/Neplatná sekvence not: schemaVersion:/);
    expect(() =>
      parseNoteSequence({
        schemaVersion: 1,
        id: 'x',
        title: 'X',
        source: 'unknown-source',
        bpm: 120,
        durationSec: 0,
        minMidi: 0,
        maxMidi: 0,
        notes: [],
      }),
    ).toThrow(/Neplatná sekvence not: source:/);
    expect(() =>
      parseNoteSequence({
        schemaVersion: 1,
        id: 'x',
        title: 'X',
        source: 'builtin',
        bpm: 120,
        durationSec: 0,
        minMidi: 70,
        maxMidi: 60,
        notes: [],
      }),
    ).toThrow(/minMidi nesmí být vyšší než maxMidi/);
    expect(() =>
      parseSequenceNote({
        id: 'n1',
        midi: 128,
        startSec: 0,
        durationSec: 0,
        velocity: 0,
        hand: 'left',
        channel: 16,
      }),
    ).toThrow(/Neplatná nota sekvence:/);
  });
});

describe('midiSongParser — .mid soubory', () => {
  it('parses BasicMIDI notes into a NoteSequence', () => {
    const sequence = parseMidiToNoteSequence(buildTestMidi(), { id: 'midi-etude' });

    expect(sequence.id).toBe('midi-etude');
    expect(sequence.title).toBe('Practice Etude');
    expect(sequence.source).toBe('midi-file');
    expect(sequence.schemaVersion).toBe(1);
    expect(sequence.bpm).toBe(120);
    expect(sequence.durationSec).toBeCloseTo(1, 3);
    expect(sequence.minMidi).toBe(48);
    expect(sequence.maxMidi).toBe(64);
    expect(sequence.notes).toHaveLength(3);

    expect(sequence.notes[0]).toEqual({
      id: 'midi-note-0',
      midi: 48,
      startSec: 0,
      durationSec: 1,
      velocity: 80,
      hand: 'left',
      channel: 1,
    });
    expect(sequence.notes[1].midi).toBe(60);
    expect(sequence.notes[1].hand).toBe('right');
    expect(sequence.notes[1].velocity).toBe(100);
    expect(sequence.notes[1].startSec).toBeCloseTo(0, 5);
    expect(sequence.notes[1].durationSec).toBeCloseTo(0.5, 5);
    expect(sequence.notes[2].midi).toBe(64);
    expect(sequence.notes[2].startSec).toBeCloseTo(0.5, 5);
    expect(sequence.notes[2].durationSec).toBeCloseTo(0.5, 5);
  });

  it('supports title override, custom hand split and deterministic ids', () => {
    const buffer = buildTestMidi();
    const sequence = parseMidiToNoteSequence(buffer, {
      title: 'Vlastní název',
      handSplitMidi: 50,
    });

    expect(sequence.title).toBe('Vlastní název');
    expect(sequence.id).toBe('midi-vlastni-nazev');
    expect(sequence.notes.find((note) => note.midi === 48)?.hand).toBe('left');
    expect(sequence.notes.find((note) => note.midi === 60)?.hand).toBe('right');
    expect(sequence.notes.find((note) => note.midi === 64)?.hand).toBe('right');
  });

  it('extracts CC64 sustain pedal events from imported MIDI files', async () => {
    const { createMidiSessionRecorder } = await import('./midiRecorder');
    const recorder = createMidiSessionRecorder();
    recorder.start(0);
    recorder.recordSustain(127, 100);
    recorder.recordNoteOn(60, 100, 150);
    recorder.recordNoteOff(60, 450);
    recorder.recordSustain(0, 900);
    recorder.stop(1000);

    const bytes = recorder.exportStandardMidiFile(120);
    const buffer = new Uint8Array(bytes).buffer;
    const sequence = parseMidiToNoteSequence(buffer, { title: 'Sustain Test' });

    expect(sequence.pedalEvents).toHaveLength(2);
    expect(sequence.pedalEvents[0]?.pedal).toBe('sustain');
    expect(sequence.pedalEvents[0]?.value).toBe(127);
    expect(sequence.pedalEvents[0]?.timeSec).toBeCloseTo(0.1, 2);
    expect(sequence.pedalEvents[1]?.value).toBe(0);
    expect(sequence.pedalEvents[1]?.timeSec).toBeCloseTo(0.9, 2);
  });

  it('rejects empty, oversized, malformed and note-less MIDI input fail-fast', () => {
    expect(() => parseMidiToNoteSequence(new ArrayBuffer(0))).toThrow(/MIDI soubor je prázdný/);
    expect(() => parseMidiToNoteSequence(new ArrayBuffer(MAX_MIDI_FILE_BYTES + 1))).toThrow(
      /MIDI soubor překračuje limit 10 MB/,
    );
    expect(() =>
      parseMidiToNoteSequence(new Uint8Array([1, 2, 3, 4]).buffer),
    ).toThrow(/Nepodařilo se načíst MIDI soubor:/);
    expect(() => parseMidiToNoteSequence(buildTestMidi(), { handSplitMidi: 128 })).toThrow(
      /Neplatné MIDI rozhraní pro rozdělení rukou/,
    );

    const emptyBuilder = new MIDIBuilder({ format: 0, timeDivision: 480 });
    emptyBuilder.flush();
    expect(() => parseMidiToNoteSequence(emptyBuilder.writeMIDI())).toThrow(
      /MIDI soubor neobsahuje žádné použitelné noty/,
    );
  });
});

describe('midiSongParser — akordové progrese', () => {
  it('converts chord names to a voiced NoteSequence with timing', () => {
    const sequence = convertChordProgressionToNoteSequence(
      {
        id: 'prog-1',
        title: 'Progres',
        chords: ['C', 'Emi'],
      },
      { bpm: 120, beatsPerChord: 4, baseOctave: 4, velocity: 100 },
    );

    expect(sequence.id).toBe('prog-1');
    expect(sequence.title).toBe('Progres');
    expect(sequence.source).toBe('chord-progression');
    expect(sequence.bpm).toBe(120);
    expect(sequence.durationSec).toBeCloseTo(4, 10);
    expect(sequence.minMidi).toBe(60);
    expect(sequence.maxMidi).toBe(71);
    expect(sequence.notes.map((note) => [note.midi, note.startSec, note.durationSec])).toEqual([
      [60, 0, 2],
      [64, 0, 2],
      [67, 0, 2],
      [64, 2, 2],
      [67, 2, 2],
      [71, 2, 2],
    ]);
    for (const note of sequence.notes) {
      expect(note.velocity).toBe(100);
      expect(note.channel).toBe(0);
      expect(note.hand).toBe('right');
    }
    expect(sequence.notes.map((note) => note.id)).toEqual([
      'chord-0-0',
      'chord-0-1',
      'chord-0-2',
      'chord-1-0',
      'chord-1-1',
      'chord-1-2',
    ]);
  });

  it('prefers sections over the legacy chords fallback and assigns left hand below split', () => {
    const withSections = convertChordProgressionToNoteSequence(
      {
        title: 'With Sections',
        chords: ['D'],
        sections: [
          { type: 'verse', label: 'Verse', chords: ['C'] },
          { type: 'chorus', chords: ['G', 'Am'] },
        ],
      },
      { bpm: 120, beatsPerChord: 2, baseOctave: 4 },
    );

    expect(withSections.id).toBe('chords-with-sections');
    expect(withSections.durationSec).toBeCloseTo(3, 10);
    expect(withSections.notes).toHaveLength(9);
    expect(withSections.notes[0].startSec).toBe(0);
    expect(withSections.notes[3]).toMatchObject({ midi: 67, startSec: 1, hand: 'right' });
    expect(withSections.notes[6]).toMatchObject({ midi: 69, startSec: 2, hand: 'right' });

    const lowVoicing = convertChordProgressionToNoteSequence(
      { title: 'Low', chords: ['C'] },
      { baseOctave: 3, bpm: 90 },
    );
    expect(lowVoicing.notes.map((note) => note.midi)).toEqual([48, 52, 55]);
    expect(lowVoicing.notes.every((note) => note.hand === 'left')).toBe(true);
  });

  it('converts every built-in SongLibrary chord progression', () => {
    POPULAR_SONGS.forEach((song, index) => {
      const sequence = convertChordProgressionToNoteSequence(song, {
        id: `builtin-${String(index)}`,
      });
      expect(sequence.notes.length, song.title).toBeGreaterThan(0);
      expect(sequence.durationSec, song.title).toBeGreaterThan(0);
      expect(sequence.source).toBe('chord-progression');
      const uniqueIds = new Set(sequence.notes.map((note) => note.id));
      expect(uniqueIds.size, song.title).toBe(sequence.notes.length);
    });
  });

  it('rejects invalid chords, empty progressions and invalid options fail-fast', () => {
    expect(() =>
      convertChordProgressionToNoteSequence({ title: '', chords: ['C'] }),
    ).toThrow(/neprázdný název/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'Empty', chords: [] }),
    ).toThrow(/neobsahuje žádné akordy/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'NoChords' }),
    ).toThrow(/musí obsahovat pole chords nebo sections/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'Bad', chords: ['Hxyz'] }),
    ).toThrow(/Neplatný název akordu: Hxyz/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'Blank', chords: ['  '] }),
    ).toThrow(/musí být neprázdný řetězec/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'BadBpm', chords: ['C'] }, { bpm: 19 }),
    ).toThrow(/Neplatné BPM: 19/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'BadBpm', chords: ['C'] }, { bpm: 301 }),
    ).toThrow(/Neplatné BPM: 301/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'BadBeats', chords: ['C'] }, { beatsPerChord: 0 }),
    ).toThrow(/Neplatný počet dob na akord/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'BadOctave', chords: ['C'] }, { baseOctave: 8 }),
    ).toThrow(/Neplatná základní oktáva akordů/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'BadVel', chords: ['C'] }, { velocity: 128 }),
    ).toThrow(/Neplatná velocity/);
    expect(() =>
      convertChordProgressionToNoteSequence({ title: 'BadSplit', chords: ['C'] }, { handSplitMidi: 60.5 }),
    ).toThrow(/Neplatné MIDI rozhraní pro rozdělení rukou/);
  });
});
