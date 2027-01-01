import { describe, expect, it } from 'vitest';
import { PlaybackEngine, type PlaybackAudioSink } from './playbackEngine';
import type {
  NoteSequence,
  PracticeHand,
  SequenceNote,
} from './schemas/noteSequence.schema';

interface TestNoteInput {
  readonly id?: string;
  readonly midi: number;
  readonly startSec: number;
  readonly durationSec?: number;
  readonly hand?: PracticeHand;
  readonly velocity?: number;
  readonly channel?: number;
}

type SinkCall =
  | { readonly kind: 'noteOn'; readonly midi: number; readonly velocity: number }
  | { readonly kind: 'noteOff'; readonly midi: number };

class RecordingAudioSink implements PlaybackAudioSink {
  readonly calls: SinkCall[] = [];

  noteOn(midi: number, velocity: number): void {
    this.calls.push({ kind: 'noteOn', midi, velocity });
  }

  noteOff(midi: number): void {
    this.calls.push({ kind: 'noteOff', midi });
  }
}

function makeSequence(notes: readonly TestNoteInput[]): NoteSequence {
  const fullNotes: SequenceNote[] = notes.map((input, index) => ({
    id: input.id ?? `n${String(index + 1)}`,
    midi: input.midi,
    startSec: input.startSec,
    durationSec: input.durationSec ?? 0.5,
    velocity: input.velocity ?? 100,
    hand: input.hand ?? 'right',
    channel: input.channel ?? 0,
  }));
  const durationSec = fullNotes.reduce(
    (latestEnd, note) => Math.max(latestEnd, note.startSec + note.durationSec),
    0,
  );
  return {
    schemaVersion: 1,
    id: 'test-sequence',
    title: 'Test Sequence',
    source: 'builtin',
    bpm: 120,
    durationSec,
    minMidi: fullNotes.reduce((minimum, note) => Math.min(minimum, note.midi), 127),
    maxMidi: fullNotes.reduce((maximum, note) => Math.max(maximum, note.midi), 0),
    notes: fullNotes,
    pedalEvents: [],
  };
}

describe('PlaybackEngine — validace a stav', () => {
  it('validates options and control inputs fail-fast', () => {
    expect(() => new PlaybackEngine({ tempoMultiplier: 0.24 })).toThrow(
      /Neplatná rychlost přehrávání: 0\.24/,
    );
    expect(() => new PlaybackEngine({ tempoMultiplier: 2.01 })).toThrow(
      /Neplatná rychlost přehrávání: 2\.01/,
    );
    expect(() => new PlaybackEngine({ tempoMultiplier: Number.NaN })).toThrow(
      /Neplatná rychlost přehrávání/,
    );
    expect(() => new PlaybackEngine({ waitToleranceMs: -1 })).toThrow(
      /Neplatná tolerance Wait Mode/,
    );
    expect(() => new PlaybackEngine({ waitToleranceMs: 10001 })).toThrow(
      /Neplatná tolerance Wait Mode/,
    );

    const engine = new PlaybackEngine();
    expect(() => engine.play()).toThrow(/bez načtené sekvence/);
    expect(() => engine.seek(0)).toThrow(/bez načtené sekvence/);
    expect(() => engine.setLoop(0, 1)).toThrow(/bez načtené sekvence/);
    expect(() => engine.loadSequence(null)).toThrow(/Neplatná sekvence not:/);

    const sequence = makeSequence([{ midi: 60, startSec: 0, durationSec: 1 }]);
    engine.loadSequence(sequence);
    expect(engine.getSequence()?.id).toBe('test-sequence');
    expect(engine.getDurationSec()).toBe(1);
    expect(engine.getStatus()).toBe('stopped');
    expect(engine.isPlaying()).toBe(false);
    expect(engine.getState()).toMatchObject({
      status: 'stopped',
      positionSec: 0,
      durationSec: 1,
      tempoMultiplier: 1,
      handFilter: 'both',
      waitMode: false,
      loopA: null,
      loopB: null,
    });

    engine.setTempoMultiplier(0.25);
    engine.setTempoMultiplier(2);
    expect(engine.getTempoMultiplier()).toBe(2);
    expect(() => engine.setTempoMultiplier(0.249)).toThrow(/Neplatná rychlost přehrávání/);
    expect(() => engine.setTempoMultiplier(2.001)).toThrow(/Neplatná rychlost přehrávání/);

    engine.setWaitToleranceMs(0);
    expect(engine.getWaitToleranceMs()).toBe(0);
    expect(() => engine.setWaitToleranceMs(Number.POSITIVE_INFINITY)).toThrow(
      /Neplatná tolerance Wait Mode/,
    );

    expect(() => engine.update(-0.1)).toThrow(/Neplatný časový krok přehrávání/);
    expect(() => engine.update(Number.NaN)).toThrow(/Neplatný časový krok přehrávání/);
    expect(() => engine.seek(-0.01)).toThrow(/Neplatná pozice přehrávání/);
    expect(() => engine.seek(1.01)).toThrow(/Neplatná pozice přehrávání/);
    expect(() => engine.setLoop(-0.1, 0.5)).toThrow(/Neplatná A-B smyčka/);
    expect(() => engine.setLoop(0.5, 0.5)).toThrow(/Neplatná A-B smyčka/);
    expect(() => engine.setLoop(0, 1.5)).toThrow(/Neplatná A-B smyčka/);
    expect(() => engine.setLoop(0.2, null)).toThrow(/obě meze nebo obě null/);
    expect(() => engine.handleUserNoteOn(-1)).toThrow(/Neplatné MIDI číslo noty/);
    expect(() => engine.handleUserNoteOn(128)).toThrow(/Neplatné MIDI číslo noty/);
  });

  it('advances timing, triggers auto notes and finishes at sequence end', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({
      audioSink: sink,
      handFilter: 'both',
      autoPlayPracticedHand: true,
    });
    engine.loadSequence(
      makeSequence([
        { id: 'n1', midi: 60, startSec: 0, durationSec: 0.5 },
        { id: 'n2', midi: 64, startSec: 0.25, durationSec: 0.5 },
      ]),
    );

    engine.play();
    expect(engine.getPositionSec()).toBe(0);
    expect(sink.calls).toEqual([{ kind: 'noteOn', midi: 60, velocity: 100 }]);
    expect(engine.getState().activeAutoNoteIds).toEqual(['n1']);

    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(0.2, 10);
    expect(sink.calls).toHaveLength(1);

    engine.update(0.1);
    expect(engine.getPositionSec()).toBeCloseTo(0.3, 10);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 60, velocity: 100 },
      { kind: 'noteOn', midi: 64, velocity: 100 },
    ]);

    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(0.5, 10);
    expect(sink.calls[2]).toEqual({ kind: 'noteOff', midi: 60 });

    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(0.7, 10);
    expect(sink.calls).toHaveLength(3);

    engine.update(0.1);
    expect(engine.getStatus()).toBe('paused');
    expect(engine.isPlaying()).toBe(false);
    expect(engine.getPositionSec()).toBeCloseTo(0.75, 10);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 60, velocity: 100 },
      { kind: 'noteOn', midi: 64, velocity: 100 },
      { kind: 'noteOff', midi: 60 },
      { kind: 'noteOff', midi: 64 },
    ]);

    engine.play();
    expect(engine.getPositionSec()).toBe(0);
    expect(engine.isPlaying()).toBe(true);
    expect(sink.calls[4]).toEqual({ kind: 'noteOn', midi: 60, velocity: 100 });

    engine.stop();
    expect(engine.getStatus()).toBe('stopped');
    expect(engine.getPositionSec()).toBe(0);
    expect(sink.calls[5]).toEqual({ kind: 'noteOff', midi: 60 });
  });

  it('supports pause, resume, seek and stop cleanup', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({
      audioSink: sink,
      autoPlayPracticedHand: true,
    });
    engine.loadSequence(makeSequence([{ midi: 60, startSec: 0, durationSec: 1 }]));

    engine.play();
    expect(engine.isPlaying()).toBe(true);
    expect(sink.calls).toEqual([{ kind: 'noteOn', midi: 60, velocity: 100 }]);

    engine.pause();
    expect(engine.getStatus()).toBe('paused');
    expect(engine.getPositionSec()).toBe(0);
    expect(sink.calls[1]).toEqual({ kind: 'noteOff', midi: 60 });
    engine.update(0.5);
    expect(engine.getPositionSec()).toBe(0);

    engine.stop();
    expect(engine.getStatus()).toBe('stopped');
    engine.play();
    expect(engine.getStatus()).toBe('playing');
    expect(sink.calls[2]).toEqual({ kind: 'noteOn', midi: 60, velocity: 100 });

    engine.seek(0.5);
    expect(engine.getPositionSec()).toBe(0.5);
    expect(sink.calls[3]).toEqual({ kind: 'noteOff', midi: 60 });
    engine.update(0.4);
    expect(engine.getPositionSec()).toBeCloseTo(0.9, 10);
    engine.update(0.1);
    expect(engine.getStatus()).toBe('paused');
    expect(engine.getPositionSec()).toBe(1);

    engine.stop();
    expect(engine.getPositionSec()).toBe(0);
    expect(engine.getStatus()).toBe('stopped');
  });

  it('applies tempo multiplier to playback time', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({
      audioSink: sink,
      autoPlayPracticedHand: true,
      tempoMultiplier: 2,
    });
    engine.loadSequence(
      makeSequence([{ midi: 60, startSec: 1, durationSec: 0.2 }]),
    );

    engine.play();
    engine.update(0.25);
    expect(engine.getPositionSec()).toBeCloseTo(0.5, 10);
    expect(sink.calls).toHaveLength(0);

    engine.update(0.25);
    expect(engine.getPositionSec()).toBeCloseTo(1, 10);
    expect(sink.calls).toEqual([{ kind: 'noteOn', midi: 60, velocity: 100 }]);

    engine.setTempoMultiplier(0.5);
    engine.update(0.4);
    expect(engine.getPositionSec()).toBeCloseTo(1.2, 10);
    expect(sink.calls[1]).toEqual({ kind: 'noteOff', midi: 60 });
  });
});

describe('PlaybackEngine — ruce a doprovod', () => {
  const sequence = makeSequence([
    { id: 'left', midi: 48, startSec: 0, durationSec: 0.5, hand: 'left' },
    { id: 'right', midi: 72, startSec: 0, durationSec: 0.5, hand: 'right' },
  ]);

  it('auto-plays only the accompaniment hand when practicing left', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({ audioSink: sink, handFilter: 'left' });
    engine.loadSequence(sequence);

    engine.play();
    expect(engine.getState().handFilter).toBe('left');
    expect(sink.calls).toEqual([{ kind: 'noteOn', midi: 72, velocity: 100 }]);
    expect(engine.getState().activeAutoNoteIds).toEqual(['right']);

    engine.update(0.5);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 72, velocity: 100 },
      { kind: 'noteOff', midi: 72 },
    ]);
    expect(engine.getStatus()).toBe('paused');
  });

  it('auto-plays only the accompaniment hand when practicing right', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({ audioSink: sink, handFilter: 'right' });
    engine.loadSequence(sequence);

    engine.play();
    expect(sink.calls).toEqual([{ kind: 'noteOn', midi: 48, velocity: 100 }]);
    engine.stop();
    expect(sink.calls[1]).toEqual({ kind: 'noteOff', midi: 48 });
  });

  it('auto-plays practiced notes only when explicitly enabled', () => {
    const silentSink = new RecordingAudioSink();
    const silentEngine = new PlaybackEngine({ audioSink: silentSink, handFilter: 'both' });
    silentEngine.loadSequence(sequence);
    silentEngine.play();
    expect(silentSink.calls).toEqual([]);

    const fullSink = new RecordingAudioSink();
    const fullEngine = new PlaybackEngine({
      audioSink: fullSink,
      handFilter: 'left',
      autoPlayPracticedHand: true,
    });
    fullEngine.loadSequence(sequence);
    fullEngine.play();
    expect(fullSink.calls).toEqual([
      { kind: 'noteOn', midi: 48, velocity: 100 },
      { kind: 'noteOn', midi: 72, velocity: 100 },
    ]);
  });
});

describe('PlaybackEngine — A-B smyčka', () => {
  it('wraps playback from B back to A and replays events', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({
      audioSink: sink,
      autoPlayPracticedHand: true,
    });
    engine.loadSequence(
      makeSequence([
        { midi: 60, startSec: 0.5, durationSec: 0.1 },
        { midi: 64, startSec: 1, durationSec: 0.2 },
      ]),
    );

    engine.setLoop(0.4, 0.9);
    expect(engine.getLoop()).toEqual({ a: 0.4, b: 0.9 });
    engine.play();

    engine.update(0.6);
    expect(engine.getPositionSec()).toBeCloseTo(0.6, 10);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 60, velocity: 100 },
      { kind: 'noteOff', midi: 60 },
    ]);

    engine.update(0.25);
    expect(engine.getPositionSec()).toBeCloseTo(0.85, 10);

    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(0.55, 10);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 60, velocity: 100 },
      { kind: 'noteOff', midi: 60 },
      { kind: 'noteOn', midi: 60, velocity: 100 },
    ]);

    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(0.75, 10);
    expect(sink.calls[3]).toEqual({ kind: 'noteOff', midi: 60 });
    expect(engine.getStatus()).toBe('playing');

    engine.clearLoop();
    expect(engine.getLoop()).toBeNull();
  });

  it('releases sounding auto notes when crossing the loop end', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({
      audioSink: sink,
      autoPlayPracticedHand: true,
    });
    engine.loadSequence(
      makeSequence([{ midi: 60, startSec: 0.5, durationSec: 0.8 }]),
    );
    engine.setLoop(0.4, 0.9);
    engine.play();

    engine.update(1.05);
    expect(engine.getPositionSec()).toBeCloseTo(0.55, 10);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 60, velocity: 100 },
      { kind: 'noteOff', midi: 60 },
      { kind: 'noteOn', midi: 60, velocity: 100 },
    ]);
  });
});

describe('PlaybackEngine — Wait Mode', () => {
  it('pauses for practiced notes, auto-plays accompaniment and supports tolerance + octave folding', () => {
    const sink = new RecordingAudioSink();
    const engine = new PlaybackEngine({
      audioSink: sink,
      handFilter: 'left',
      waitMode: true,
      waitToleranceMs: 150,
      keyboardRange: 25,
    });
    engine.loadSequence(
      makeSequence([
        { id: 'n1', midi: 48, startSec: 0.5, durationSec: 0.3, hand: 'left' },
        { id: 'n2', midi: 64, startSec: 1.0, durationSec: 0.3, hand: 'left' },
        { id: 'n3', midi: 72, startSec: 0.5, durationSec: 0.3, hand: 'right' },
      ]),
    );

    engine.play();
    expect(engine.isPlaying()).toBe(true);
    expect(engine.isWaiting()).toBe(false);
    expect(sink.calls).toEqual([]);

    engine.update(0.4);
    expect(engine.getPositionSec()).toBeCloseTo(0.4, 10);
    expect(engine.isWaiting()).toBe(false);

    engine.update(0.2);
    expect(engine.getPositionSec()).toBe(0.5);
    expect(engine.isWaiting()).toBe(true);
    expect(sink.calls).toEqual([{ kind: 'noteOn', midi: 72, velocity: 100 }]);
    expect(engine.getWaitState()).toEqual({
      active: true,
      timeSec: 0.5,
      notes: [
        {
          noteId: 'n1',
          originalMidi: 48,
          requiredMidi: 60,
          matched: false,
        },
      ],
    });

    engine.update(0.5);
    expect(engine.getPositionSec()).toBe(0.5);
    expect(engine.getWaitState()?.notes[0].matched).toBe(false);

    expect(engine.handleUserNoteOn(61)).toEqual({
      matched: false,
      waitCompleted: false,
      matchedNoteIds: [],
    });
    expect(engine.isWaiting()).toBe(true);

    expect(engine.handleUserNoteOn(60)).toEqual({
      matched: true,
      waitCompleted: true,
      matchedNoteIds: ['n1'],
    });
    expect(engine.isWaiting()).toBe(false);
    expect(engine.getWaitState()).toBeNull();

    engine.update(0.1);
    expect(engine.getPositionSec()).toBeCloseTo(0.6, 10);

    expect(engine.handleUserNoteOn(64)).toEqual({
      matched: false,
      waitCompleted: false,
      matchedNoteIds: [],
    });

    engine.update(0.3);
    expect(engine.getPositionSec()).toBeCloseTo(0.9, 10);
    expect(engine.handleUserNoteOn(64)).toEqual({
      matched: true,
      waitCompleted: false,
      matchedNoteIds: ['n2'],
    });

    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(1.1, 10);
    expect(engine.isWaiting()).toBe(false);
    expect(sink.calls).toEqual([
      { kind: 'noteOn', midi: 72, velocity: 100 },
      { kind: 'noteOff', midi: 72 },
    ]);
  });

  it('waits until all notes of a chord are played', () => {
    const engine = new PlaybackEngine({
      handFilter: 'left',
      waitMode: true,
      keyboardRange: 88,
    });
    engine.loadSequence(
      makeSequence([
        { id: 'c1', midi: 60, startSec: 0.5, durationSec: 0.2, hand: 'left' },
        { id: 'c2', midi: 64, startSec: 0.5, durationSec: 0.2, hand: 'left' },
      ]),
    );
    engine.play();
    engine.update(0.5);

    expect(engine.isWaiting()).toBe(true);
    expect(engine.getWaitState()?.notes).toHaveLength(2);

    expect(engine.handleUserNoteOn(60)).toEqual({
      matched: true,
      waitCompleted: false,
      matchedNoteIds: ['c1'],
    });
    expect(engine.isWaiting()).toBe(true);
    expect(engine.getWaitState()?.notes.map((note) => note.matched)).toEqual([true, false]);
    engine.update(0.2);
    expect(engine.getPositionSec()).toBe(0.5);

    expect(engine.handleUserNoteOn(64)).toEqual({
      matched: true,
      waitCompleted: true,
      matchedNoteIds: ['c2'],
    });
    expect(engine.isWaiting()).toBe(false);
    engine.update(0.1);
    expect(engine.getPositionSec()).toBeCloseTo(0.6, 10);
  });

  it('clears pending wait when Wait Mode is disabled and resumes playback', () => {
    const engine = new PlaybackEngine({
      handFilter: 'left',
      waitMode: true,
    });
    engine.loadSequence(
      makeSequence([
        { id: 'n1', midi: 60, startSec: 0.5, durationSec: 0.2, hand: 'left' },
        { id: 'n2', midi: 64, startSec: 1, durationSec: 0.2, hand: 'left' },
      ]),
    );
    engine.play();
    engine.update(0.5);
    expect(engine.isWaiting()).toBe(true);

    engine.setWaitMode(false);
    expect(engine.isWaiting()).toBe(false);
    engine.update(0.2);
    expect(engine.getPositionSec()).toBeCloseTo(0.7, 10);

    engine.setWaitMode(true);
    engine.update(0.3);
    expect(engine.getPositionSec()).toBe(1);
    expect(engine.isWaiting()).toBe(true);
  });
});

describe('PlaybackEngine — sustain pedál (CC64)', () => {
  it('replays sustain pedal events, releases on pause/stop, and restores state on seek', () => {
    const pedalCalls: Array<{ pedal: string; value: number }> = [];
    const sink = {
      noteOn: () => undefined,
      noteOff: () => undefined,
      setPedal: (pedal: 'sustain', value: number) => {
        pedalCalls.push({ pedal, value });
      },
    };
    const engine = new PlaybackEngine({
      audioSink: sink,
      autoPlayPracticedHand: true,
    });
    const seq = {
      ...makeSequence([
        { id: 'n1', midi: 60, startSec: 0.2, durationSec: 0.3 },
        { id: 'n2', midi: 64, startSec: 1.0, durationSec: 0.4 },
      ]),
      pedalEvents: [
        { timeSec: 0.1, pedal: 'sustain' as const, value: 127 },
        { timeSec: 0.8, pedal: 'sustain' as const, value: 0 },
        { timeSec: 0.9, pedal: 'sustain' as const, value: 127 },
        { timeSec: 1.4, pedal: 'sustain' as const, value: 0 },
      ],
    };

    engine.loadSequence(seq);
    engine.play();
    engine.update(0.5);
    expect(pedalCalls).toEqual([{ pedal: 'sustain', value: 127 }]);

    // Pause releases active sustain immediately
    engine.pause();
    expect(pedalCalls).toEqual([
      { pedal: 'sustain', value: 127 },
      { pedal: 'sustain', value: 0 },
    ]);

    // Resume at 0.5s restores sustain (still inside 0.1..0.8 interval)
    engine.play();
    expect(pedalCalls[pedalCalls.length - 1]).toEqual({ pedal: 'sustain', value: 127 });

    // Advance past 0.8s lifts pedal
    engine.update(0.35);
    expect(pedalCalls[pedalCalls.length - 1]).toEqual({ pedal: 'sustain', value: 0 });

    // Seek directly into second sustain interval (1.1s) restores sustain
    engine.seek(1.1);
    expect(pedalCalls[pedalCalls.length - 1]).toEqual({ pedal: 'sustain', value: 127 });

    // Stop releases sustain cleanly
    engine.stop();
    expect(pedalCalls[pedalCalls.length - 1]).toEqual({ pedal: 'sustain', value: 0 });
  });
});
