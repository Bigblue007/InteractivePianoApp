import { BasicMIDI } from 'spessasynth_core';
import { describe, expect, it } from 'vitest';
import {
  createMidiSessionRecorder,
  MidiSessionRecorderImpl,
  type MidiRecordedEvent,
} from './midiRecorder';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function parseNotes(bytes: Uint8Array) {
  const midi = BasicMIDI.fromArrayBuffer(toArrayBuffer(bytes), 'recording.mid');
  const channelNotes = midi.getNoteTimes();
  const allNotes = channelNotes.flat();
  return { midi, notes: [...allNotes].sort((a, b) => a.start - b.start || a.midiNote - b.midiNote) };
}

describe('MidiSessionRecorder — základní chování', () => {
  it('records noteOn/noteOff/sustain events with relative times', () => {
    const recorder = new MidiSessionRecorderImpl({ id: 'take-1' });
    recorder.start(1000);

    recorder.recordNoteOn(60, 100, 1000);
    recorder.recordNoteOff(60, 1400);
    recorder.recordSustain(127, 1500);
    recorder.recordSustain(0, 1800);
    recorder.recordNoteOn(64, 90, 1900);
    recorder.recordNoteOff(64, 2200);
    recorder.stop(2500);

    expect(recorder.isRecording()).toBe(false);
    expect(recorder.getEventCount()).toBe(6);
    expect(recorder.getDurationSec()).toBeCloseTo(1.5, 10);
    const events: readonly MidiRecordedEvent[] = recorder.getEvents();
    expect(events).toEqual([
      { type: 'noteOn', midi: 60, velocity: 100, timeSec: 0 },
      { type: 'noteOff', midi: 60, timeSec: 0.4 },
      { type: 'sustain', value: 127, timeSec: 0.5 },
      { type: 'sustain', value: 0, timeSec: 0.8 },
      { type: 'noteOn', midi: 64, velocity: 90, timeSec: 0.9 },
      { type: 'noteOff', midi: 64, timeSec: 1.2 },
    ]);
  });

  it('resets data on start and clears everything on clear', () => {
    const recorder = createMidiSessionRecorder();
    expect(recorder.isRecording()).toBe(false);
    expect(recorder.getDurationSec()).toBe(0);
    expect(recorder.getEventCount()).toBe(0);

    recorder.start(0);
    expect(recorder.isRecording()).toBe(true);
    recorder.recordNoteOn(60, 100, 0);
    recorder.stop(1000);
    expect(recorder.getEventCount()).toBe(1);
    expect(recorder.getDurationSec()).toBeCloseTo(1, 10);

    recorder.start(2000);
    expect(recorder.getEventCount()).toBe(0);
    expect(recorder.isRecording()).toBe(true);
    recorder.recordNoteOn(64, 100, 2200);
    recorder.stop(2300);
    expect(recorder.getEventCount()).toBe(1);
    expect(recorder.getDurationSec()).toBeCloseTo(0.3, 10);

    recorder.clear();
    expect(recorder.isRecording()).toBe(false);
    expect(recorder.getEventCount()).toBe(0);
    expect(recorder.getDurationSec()).toBe(0);
    expect(() => recorder.toNoteSequence()).toThrow(/Nahrávka neobsahuje žádné noty/);
    expect(() => recorder.exportStandardMidiFile()).toThrow(
      /Nahrávka neobsahuje žádné události k exportu/,
    );
  });

  it('supports automatic recording on the first note or sustain', () => {
    const recorder = createMidiSessionRecorder({ autoRecord: true, id: 'auto' });
    expect(recorder.isAutoRecordEnabled()).toBe(true);

    recorder.recordNoteOn(60, 100, 1000);
    expect(recorder.isRecording()).toBe(true);
    expect(recorder.getEventCount()).toBe(1);
    recorder.recordNoteOff(60, 1600);
    recorder.stop(2000);

    const sequence = recorder.toNoteSequence();
    expect(sequence.id).toBe('auto');
    expect(sequence.durationSec).toBeCloseTo(1, 10);
    expect(sequence.notes).toHaveLength(1);
    expect(sequence.notes[0].startSec).toBe(0);
    expect(sequence.notes[0].durationSec).toBeCloseTo(0.6, 10);

    const sustainAuto = createMidiSessionRecorder({ autoRecord: true });
    sustainAuto.recordSustain(127, 500);
    expect(sustainAuto.isRecording()).toBe(true);
    sustainAuto.recordNoteOn(60, 100, 700);
    sustainAuto.stop(1000);
    const sustainSequence = sustainAuto.toNoteSequence();
    expect(sustainSequence.notes[0].startSec).toBeCloseTo(0.2, 10);
    expect(sustainSequence.notes[0].durationSec).toBeCloseTo(0.3, 10);

    const manual = createMidiSessionRecorder();
    manual.recordNoteOn(60, 100, 1000);
    manual.recordSustain(127, 1100);
    manual.recordNoteOff(60, 1200);
    expect(manual.isRecording()).toBe(false);
    expect(manual.getEventCount()).toBe(0);

    const autoOffOnly = createMidiSessionRecorder({ autoRecord: true });
    autoOffOnly.recordNoteOff(60, 1000);
    expect(autoOffOnly.isRecording()).toBe(false);
    expect(autoOffOnly.getEventCount()).toBe(0);

    autoOffOnly.setAutoRecordEnabled(false);
    expect(autoOffOnly.isAutoRecordEnabled()).toBe(false);
    autoOffOnly.setAutoRecordEnabled(true);
    expect(autoOffOnly.isAutoRecordEnabled()).toBe(true);
  });
});

describe('MidiSessionRecorder — validace', () => {
  it('rejects invalid lifecycle calls and event inputs', () => {
    expect(() => new MidiSessionRecorderImpl({ id: '   ' })).toThrow(
      /ID nahrávky nesmí být prázdné/,
    );
    expect(() => new MidiSessionRecorderImpl({ handSplitMidi: 128 })).toThrow(
      /Neplatné MIDI rozhraní pro rozdělení rukou/,
    );

    const recorder = createMidiSessionRecorder();
    expect(() => recorder.start(-1)).toThrow(/Neplatný čas v milisekundách/);
    expect(() => recorder.start(Number.NaN)).toThrow(/Neplatný čas v milisekundách/);

    recorder.start(1000);
    expect(() => recorder.start(1100)).toThrow(/Nahrávání již běží/);
    expect(recorder.getDurationSec(1500)).toBeCloseTo(0.5, 10);
    expect(() => recorder.getDurationSec(900)).toThrow(/před začátkem nahrávání/);
    expect(() => recorder.recordNoteOn(-1, 100, 1100)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => recorder.recordNoteOn(128, 100, 1100)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => recorder.recordNoteOn(60, 0, 1100)).toThrow(/Neplatná velocity/);
    expect(() => recorder.recordNoteOn(60, 128, 1100)).toThrow(/Neplatná velocity/);
    expect(() => recorder.recordNoteOff(60.5, 1100)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => recorder.recordSustain(-1, 1100)).toThrow(/Neplatná hodnota sustain pedálu/);
    expect(() => recorder.recordSustain(128, 1100)).toThrow(/Neplatná hodnota sustain pedálu/);
    expect(() => recorder.recordNoteOn(60, 100, 900)).toThrow(/před začátkem nahrávání/);
    expect(() => recorder.recordNoteOn(60, 100, 1200)).not.toThrow();
    expect(() => recorder.recordNoteOn(64, 100, 1100)).toThrow(/musí být vzestupný/);
    expect(() => recorder.stop(1150)).toThrow(/před poslední zaznamenanou událostí/);
    recorder.stop(1300);
    expect(recorder.getDurationSec(9999)).toBeCloseTo(0.3, 10);
    expect(() => recorder.stop(900)).not.toThrow();

    recorder.clear();
    recorder.start(0);
    recorder.recordNoteOn(60, 100, 0);
    recorder.recordNoteOff(60, 0);
    recorder.stop(1000);
    expect(() => recorder.toNoteSequence()).toThrow(/Neplatná délka noty v nahrávce/);

    const emptyTake = createMidiSessionRecorder();
    emptyTake.start(0);
    emptyTake.stop(1000);
    expect(() => emptyTake.toNoteSequence()).toThrow(/Nahrávka neobsahuje žádné noty/);
    expect(() => emptyTake.exportStandardMidiFile()).toThrow(
      /Nahrávka neobsahuje žádné události k exportu/,
    );
    expect(() => emptyTake.toNoteSequence('   ')).toThrow(/Název nahrávky nesmí být prázdný/);
    expect(() => recorder.toNoteSequence('X', 19)).toThrow(/Neplatné BPM/);
    expect(() => recorder.toNoteSequence('X', 301)).toThrow(/Neplatné BPM/);
  });
});

describe('MidiSessionRecorder — toNoteSequence', () => {
  it('pairs repeated noteOns in FIFO order and splits hands by pitch', () => {
    const recorder = createMidiSessionRecorder({ id: 'take-1', handSplitMidi: 60 });
    recorder.start(1000);
    recorder.recordNoteOn(60, 100, 1000);
    recorder.recordNoteOn(60, 90, 1100);
    recorder.recordNoteOff(60, 1400);
    recorder.recordNoteOff(60, 1600);
    recorder.recordNoteOn(48, 80, 1700);
    recorder.recordNoteOff(48, 1900);
    recorder.recordSustain(127, 1950);
    recorder.stop(2000);

    const sequence = recorder.toNoteSequence();
    expect(sequence.id).toBe('take-1');
    expect(sequence.title).toBe('Volná hra');
    expect(sequence.source).toBe('free-play-recording');
    expect(sequence.bpm).toBe(120);
    expect(sequence.durationSec).toBeCloseTo(1, 10);
    expect(sequence.minMidi).toBe(48);
    expect(sequence.maxMidi).toBe(60);
    expect(sequence.notes).toHaveLength(3);
    expect(sequence.notes[0]).toEqual({
      id: 'rec-note-0',
      midi: 60,
      startSec: 0,
      durationSec: 0.4,
      velocity: 100,
      hand: 'right',
      channel: 0,
    });
    expect(sequence.notes[1]).toMatchObject({
      id: 'rec-note-1',
      midi: 60,
      velocity: 90,
      hand: 'right',
      channel: 0,
    });
    expect(sequence.notes[1].startSec).toBeCloseTo(0.1, 10);
    expect(sequence.notes[1].durationSec).toBeCloseTo(0.5, 10);
    expect(sequence.notes[2]).toMatchObject({
      id: 'rec-note-2',
      midi: 48,
      velocity: 80,
      hand: 'left',
      channel: 0,
    });
    expect(sequence.notes[2].startSec).toBeCloseTo(0.7, 10);
    expect(sequence.notes[2].durationSec).toBeCloseTo(0.2, 10);
    // Recorded sustain at 0.95s is preserved and automatically released at sequence end (1.0s)
    expect(sequence.pedalEvents).toEqual([
      { timeSec: 0.95, pedal: 'sustain', value: 127 },
      { timeSec: 1, pedal: 'sustain', value: 0 },
    ]);
  });

  it('closes unfinished notes at stop time and supports title/bpm overrides', () => {
    const recorder = createMidiSessionRecorder();
    recorder.start(0);
    recorder.recordNoteOn(60, 100, 0);
    recorder.recordNoteOn(64, 80, 500);
    recorder.recordNoteOff(60, 1000);
    recorder.stop(1500);

    const sequence = recorder.toNoteSequence('  Můj take  ', 90);
    expect(sequence.id).toBe('free-play-0');
    expect(sequence.title).toBe('Můj take');
    expect(sequence.bpm).toBe(90);
    expect(sequence.durationSec).toBeCloseTo(1.5, 10);
    expect(sequence.notes).toEqual([
      {
        id: 'rec-note-0',
        midi: 60,
        startSec: 0,
        durationSec: 1,
        velocity: 100,
        hand: 'right',
        channel: 0,
      },
      {
        id: 'rec-note-1',
        midi: 64,
        startSec: 0.5,
        durationSec: 1,
        velocity: 80,
        hand: 'right',
        channel: 0,
      },
    ]);
  });
});

describe('MidiSessionRecorder — exportStandardMidiFile (SMF Format 0)', () => {
  it('exports a valid MIDI file readable by BasicMIDI.fromArrayBuffer', () => {
    const recorder = createMidiSessionRecorder();
    recorder.start(0);
    recorder.recordNoteOn(60, 100, 0);
    recorder.recordNoteOff(60, 500);
    recorder.recordNoteOn(64, 90, 1000);
    recorder.recordSustain(127, 1200);
    recorder.recordNoteOff(64, 1500);
    recorder.recordSustain(0, 2000);
    recorder.stop(2500);

    const bytes = recorder.exportStandardMidiFile(120);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x4d, 0x54, 0x68, 0x64]);
    expect(Array.from(bytes.slice(14, 18))).toEqual([0x4d, 0x54, 0x72, 0x6b]);
    expect(Array.from(bytes.slice(8, 14))).toEqual([0, 0, 0, 1, 0x01, 0xe0]);

    const { midi, notes } = parseNotes(bytes);
    expect(notes).toEqual([
      { midiNote: 60, start: 0, length: 0.5, velocity: 100 },
      { midiNote: 64, start: 1, length: 0.5, velocity: 90 },
    ]);
    const tempo = midi.tempoChanges.find((change) => change.ticks === 0);
    expect(tempo?.tempo).toBeCloseTo(120, 1);
    expect(midi.duration).toBeCloseTo(2, 2);
  });

  it('closes unfinished notes and sustain and preserves bpm/metadata', () => {
    const recorder = createMidiSessionRecorder();
    recorder.start(0);
    recorder.recordNoteOn(60, 100, 0);
    recorder.recordNoteOn(64, 80, 500);
    recorder.recordSustain(127, 600);
    recorder.stop(1000);

    const bytes = recorder.exportStandardMidiFile(90);
    const { midi, notes } = parseNotes(bytes);
    expect(notes).toHaveLength(2);
    expect(notes[0].midiNote).toBe(60);
    expect(notes[0].start).toBeCloseTo(0, 5);
    expect(notes[0].length).toBeCloseTo(1, 4);
    expect(notes[0].velocity).toBe(100);
    expect(notes[1].midiNote).toBe(64);
    expect(notes[1].start).toBeCloseTo(0.5, 4);
    expect(notes[1].length).toBeCloseTo(0.5, 4);
    expect(notes[1].velocity).toBe(80);
    const tempo = midi.tempoChanges.find((change) => change.ticks === 0);
    expect(tempo?.tempo).toBeCloseTo(90, 1);
    expect(midi.format).toBe(0);
    expect(midi.timeDivision).toBe(480);
  });

  it('validates bpm and generates multi-byte delta times for long gaps', () => {
    const recorder = createMidiSessionRecorder();
    recorder.start(0);
    recorder.recordNoteOn(60, 100, 0);
    recorder.recordNoteOff(60, 100);
    recorder.recordNoteOn(67, 100, 20000);
    recorder.recordNoteOff(67, 20100);
    recorder.stop(21000);

    expect(() => recorder.exportStandardMidiFile(19)).toThrow(/Neplatné BPM/);
    expect(() => recorder.exportStandardMidiFile(301)).toThrow(/Neplatné BPM/);

    const bytes = recorder.exportStandardMidiFile(120);
    const { notes } = parseNotes(bytes);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toEqual({ midiNote: 60, start: 0, length: 0.1, velocity: 100 });
    expect(notes[1].midiNote).toBe(67);
    expect(notes[1].start).toBeCloseTo(20, 1);
    expect(notes[1].length).toBeCloseTo(0.1, 1);
  });
});
