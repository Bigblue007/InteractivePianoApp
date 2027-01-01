import {
  parseNoteSequence,
  type NoteSequence,
  type PracticeHand,
  type SequenceNote,
  type SequencePedalEvent,
} from './schemas/noteSequence.schema';

export type MidiRecordedEvent =
  | { type: 'noteOn'; midi: number; velocity: number; timeSec: number }
  | { type: 'noteOff'; midi: number; timeSec: number }
  | { type: 'sustain'; value: number; timeSec: number };

export interface MidiSessionRecorder {
  start(nowMs?: number): void;
  stop(nowMs?: number): void;
  clear(): void;
  isRecording(): boolean;
  getDurationSec(nowMs?: number): number;
  getEventCount(): number;
  recordNoteOn(midi: number, velocity: number, nowMs?: number): void;
  recordNoteOff(midi: number, nowMs?: number): void;
  recordSustain(value: number, nowMs?: number): void;
  toNoteSequence(title?: string, bpm?: number): NoteSequence;
  exportStandardMidiFile(bpm?: number): Uint8Array;
}

export interface AutoRecordMidiSessionRecorder extends MidiSessionRecorder {
  setAutoRecordEnabled(enabled: boolean): void;
  isAutoRecordEnabled(): boolean;
  getEvents(): readonly MidiRecordedEvent[];
}

export interface MidiSessionRecorderOptions {
  readonly id?: string;
  readonly autoRecord?: boolean;
  readonly handSplitMidi?: number;
}

const DEFAULT_BPM = 120;
const DEFAULT_TITLE = 'Volná hra';
const DEFAULT_HAND_SPLIT_MIDI = 60;
const MIDI_PPQ = 480;
const MIDI_CHANNEL = 0;
const SUSTAIN_CONTROLLER = 64;
const SUSTAIN_THRESHOLD = 64;

interface ActiveOnset {
  readonly midi: number;
  readonly velocity: number;
  readonly timeSec: number;
}

interface ResolvedNote {
  readonly midi: number;
  readonly velocity: number;
  readonly startSec: number;
  readonly durationSec: number;
}

function assertMidiNote(midi: number): void {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
    throw new RangeError(`Neplatné MIDI číslo noty: ${String(midi)} (povoleno 0..127)`);
  }
}

function assertVelocity(velocity: number): void {
  if (!Number.isInteger(velocity) || velocity < 1 || velocity > 127) {
    throw new RangeError(`Neplatná velocity: ${String(velocity)} (povoleno 1..127)`);
  }
}

function assertSustain(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 127) {
    throw new RangeError(
      `Neplatná hodnota sustain pedálu: ${String(value)} (povoleno 0..127)`,
    );
  }
}

function assertBpm(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 300) {
    throw new RangeError(`Neplatné BPM: ${String(bpm)} (povoleno 20..300)`);
  }
  return bpm;
}

function assertHandSplitMidi(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 127) {
    throw new RangeError(
      `Neplatné MIDI rozhraní pro rozdělení rukou: ${String(value)} (povoleno 0..127)`,
    );
  }
  return value;
}

function assertBoolean(value: boolean): boolean {
  if (typeof value !== 'boolean') {
    throw new TypeError(`Očekávána boolean hodnota (získáno: ${String(value)})`);
  }
  return value;
}

function resolveNowMs(nowMs?: number): number {
  if (nowMs === undefined) {
    return performance.now();
  }
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new RangeError(`Neplatný čas v milisekundách: ${String(nowMs)}`);
  }
  return nowMs;
}

function assignHand(midi: number, handSplitMidi: number): PracticeHand {
  return midi < handSplitMidi ? 'left' : 'right';
}

function findActiveOnsetIndex(
  active: readonly ActiveOnset[],
  midi: number,
): number {
  for (let index = 0; index < active.length; index += 1) {
    if (active[index]?.midi === midi) {
      return index;
    }
  }
  return -1;
}

function resolveRecordedNotes(
  events: readonly MidiRecordedEvent[],
  endTimeSec: number,
): readonly ResolvedNote[] {
  let active: readonly ActiveOnset[] = [];
  let resolved: readonly ResolvedNote[] = [];

  for (const event of events) {
    if (event.type === 'noteOn') {
      active = [
        ...active,
        { midi: event.midi, velocity: event.velocity, timeSec: event.timeSec },
      ];
    } else if (event.type === 'noteOff') {
      const releaseIndex = findActiveOnsetIndex(active, event.midi);
      if (releaseIndex < 0) {
        continue;
      }
      const onset = active[releaseIndex];
      if (!onset) {
        continue;
      }
      const durationSec = event.timeSec - onset.timeSec;
      if (durationSec <= 0) {
        throw new RangeError(
          `Neplatná délka noty v nahrávce: ${String(durationSec)} s (MIDI ${String(onset.midi)})`,
        );
      }
      resolved = [
        ...resolved,
        {
          midi: onset.midi,
          velocity: onset.velocity,
          startSec: onset.timeSec,
          durationSec,
        },
      ];
      active = active.filter((_, index) => index !== releaseIndex);
    }
  }

  for (const onset of active) {
    const durationSec = endTimeSec - onset.timeSec;
    if (durationSec <= 0) {
      throw new RangeError(
        `Neplatná délka nedoznělé noty v nahrávce: ${String(durationSec)} s (MIDI ${String(
          onset.midi,
        )})`,
      );
    }
    resolved = [
      ...resolved,
      {
        midi: onset.midi,
        velocity: onset.velocity,
        startSec: onset.timeSec,
        durationSec,
      },
    ];
  }

  return [...resolved].sort((left, right) => {
    if (left.startSec !== right.startSec) {
      return left.startSec - right.startSec;
    }
    if (left.midi !== right.midi) {
      return left.midi - right.midi;
    }
    if (left.velocity !== right.velocity) {
      return left.velocity - right.velocity;
    }
    return left.durationSec - right.durationSec;
  });
}

function encodeVariableLengthQuantity(value: number): readonly number[] {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`Neplatná MIDI delta-time hodnota: ${String(value)}`);
  }
  const bytes: number[] = [value & 0x7f];
  let remaining = Math.floor(value / 128);
  while (remaining > 0) {
    bytes.unshift((remaining & 0x7f) | 0x80);
    remaining = Math.floor(remaining / 128);
  }
  return bytes;
}

function encodeThreeBytes(value: number): readonly number[] {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    throw new RangeError(`Hodnota ${String(value)} se nevejde do 3 bajtů MIDI meta eventu`);
  }
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function encodeFourBytes(value: number): readonly number[] {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new RangeError(`Hodnota ${String(value)} se nevejde do 4 bajtů délky MIDI chunku`);
  }
  return [
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ];
}

function encodeStandardMidiFile(
  bpm: number,
  events: readonly MidiRecordedEvent[],
  endTimeSec: number,
): Uint8Array {
  const ticksPerSecond = (bpm / 60) * MIDI_PPQ;
  const microsecondsPerBeat = Math.round(60_000_000 / bpm);
  const trackBytes: number[] = [];

  const appendBytes = (bytes: readonly number[]): void => {
    for (const byte of bytes) {
      trackBytes.push(byte);
    }
  };

  appendBytes(encodeVariableLengthQuantity(0));
  appendBytes([0xff, 0x51, 0x03]);
  appendBytes(encodeThreeBytes(microsecondsPerBeat));

  let lastTick = 0;
  for (const event of events) {
    const tick = Math.max(lastTick, Math.round(event.timeSec * ticksPerSecond));
    appendBytes(encodeVariableLengthQuantity(tick - lastTick));
    lastTick = tick;
    if (event.type === 'noteOn') {
      appendBytes([0x90 | MIDI_CHANNEL, event.midi, event.velocity]);
    } else if (event.type === 'noteOff') {
      appendBytes([0x80 | MIDI_CHANNEL, event.midi, 0]);
    } else {
      appendBytes([0xb0 | MIDI_CHANNEL, SUSTAIN_CONTROLLER, event.value]);
    }
  }

  const endTick = Math.max(lastTick, Math.round(endTimeSec * ticksPerSecond));
  appendBytes(encodeVariableLengthQuantity(endTick - lastTick));
  appendBytes([0xff, 0x2f, 0x00]);

  const headerChunk: readonly number[] = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    0x01, 0xe0,
  ];
  const trackHeader: readonly number[] = [
    0x4d, 0x54, 0x72, 0x6b,
    ...encodeFourBytes(trackBytes.length),
  ];
  const output = new Uint8Array(
    headerChunk.length + trackHeader.length + trackBytes.length,
  );
  output.set(headerChunk, 0);
  output.set(trackHeader, headerChunk.length);
  output.set(trackBytes, headerChunk.length + trackHeader.length);
  return output;
}

export class MidiSessionRecorderImpl implements AutoRecordMidiSessionRecorder {
  private readonly id: string | undefined;
  private readonly handSplitMidi: number;
  private autoRecordEnabled: boolean;
  private recording = false;
  private startedAtMs: number | null = null;
  private stoppedDurationSec: number | null = null;
  private lastEventTimeSec = 0;
  private events: readonly MidiRecordedEvent[] = [];

  constructor(options: MidiSessionRecorderOptions = {}) {
    if (options.id !== undefined && options.id.trim().length === 0) {
      throw new Error('ID nahrávky nesmí být prázdné');
    }
    this.id = options.id;
    this.autoRecordEnabled = assertBoolean(options.autoRecord ?? false);
    this.handSplitMidi = assertHandSplitMidi(
      options.handSplitMidi ?? DEFAULT_HAND_SPLIT_MIDI,
    );
  }

  start(nowMs?: number): void {
    if (this.recording) {
      throw new Error('Nahrávání již běží');
    }
    const now = resolveNowMs(nowMs);
    this.startSession(now);
  }

  stop(nowMs?: number): void {
    if (!this.recording) {
      return;
    }
    const now = resolveNowMs(nowMs);
    const startedAtMs = this.startedAtMs;
    if (startedAtMs === null) {
      throw new Error('Nahrávání nemá platný počáteční čas');
    }
    if (now < startedAtMs) {
      throw new RangeError('Čas zastavení nesmí být před začátkem nahrávání');
    }
    const durationSec = (now - startedAtMs) / 1000;
    if (durationSec + 0.000000001 < this.lastEventTimeSec) {
      throw new RangeError('Čas zastavení nesmí být před poslední zaznamenanou událostí');
    }
    this.stoppedDurationSec = durationSec;
    this.recording = false;
  }

  clear(): void {
    this.recording = false;
    this.startedAtMs = null;
    this.stoppedDurationSec = null;
    this.lastEventTimeSec = 0;
    this.events = [];
  }

  isRecording(): boolean {
    return this.recording;
  }

  getDurationSec(nowMs?: number): number {
    if (this.startedAtMs === null) {
      return 0;
    }
    if (this.stoppedDurationSec !== null) {
      return this.stoppedDurationSec;
    }
    const now = resolveNowMs(nowMs);
    if (now < this.startedAtMs) {
      throw new RangeError('Čas nesmí být před začátkem nahrávání');
    }
    return (now - this.startedAtMs) / 1000;
  }

  getEventCount(): number {
    return this.events.length;
  }

  getEvents(): readonly MidiRecordedEvent[] {
    return this.events;
  }

  setAutoRecordEnabled(enabled: boolean): void {
    this.autoRecordEnabled = assertBoolean(enabled);
  }

  isAutoRecordEnabled(): boolean {
    return this.autoRecordEnabled;
  }

  recordNoteOn(midi: number, velocity: number, nowMs?: number): void {
    assertMidiNote(midi);
    assertVelocity(velocity);
    const now = resolveNowMs(nowMs);
    if (!this.recording) {
      if (!this.autoRecordEnabled) {
        return;
      }
      this.startSession(now);
    }
    this.appendEvent({
      type: 'noteOn',
      midi,
      velocity,
      timeSec: this.computeEventTimeSec(now),
    });
  }

  recordNoteOff(midi: number, nowMs?: number): void {
    assertMidiNote(midi);
    const now = resolveNowMs(nowMs);
    if (!this.recording) {
      return;
    }
    this.appendEvent({
      type: 'noteOff',
      midi,
      timeSec: this.computeEventTimeSec(now),
    });
  }

  recordSustain(value: number, nowMs?: number): void {
    assertSustain(value);
    const now = resolveNowMs(nowMs);
    if (!this.recording) {
      if (!this.autoRecordEnabled) {
        return;
      }
      this.startSession(now);
    }
    this.appendEvent({
      type: 'sustain',
      value,
      timeSec: this.computeEventTimeSec(now),
    });
  }

  toNoteSequence(title?: string, bpm?: number): NoteSequence {
    const resolvedTitle = (title ?? DEFAULT_TITLE).trim();
    if (resolvedTitle.length === 0) {
      throw new Error('Název nahrávky nesmí být prázdný');
    }
    const resolvedBpm = assertBpm(bpm ?? DEFAULT_BPM);
    const endTimeSec = this.getEffectiveEndTimeSec();
    const resolvedNotes = resolveRecordedNotes(this.events, endTimeSec);
    if (resolvedNotes.length === 0) {
      throw new Error('Nahrávka neobsahuje žádné noty');
    }

    const notes: SequenceNote[] = resolvedNotes.map((note, index) => ({
      id: `rec-note-${String(index)}`,
      midi: note.midi,
      startSec: note.startSec,
      durationSec: note.durationSec,
      velocity: note.velocity,
      hand: assignHand(note.midi, this.handSplitMidi),
      channel: MIDI_CHANNEL,
    }));
    const lastNoteEnd = notes.reduce(
      (latestEnd, note) => Math.max(latestEnd, note.startSec + note.durationSec),
      0,
    );
    const durationSec = Math.max(endTimeSec, lastNoteEnd);
    const pedalEvents = this.buildSequencePedalEvents(durationSec);

    return parseNoteSequence({
      schemaVersion: 1,
      id: this.id ?? `free-play-${String(Math.round(this.startedAtMs ?? 0))}`,
      title: resolvedTitle,
      source: 'free-play-recording',
      bpm: resolvedBpm,
      durationSec,
      minMidi: notes.reduce((minimum, note) => Math.min(minimum, note.midi), 127),
      maxMidi: notes.reduce((maximum, note) => Math.max(maximum, note.midi), 0),
      notes,
      pedalEvents,
    });
  }

  exportStandardMidiFile(bpm?: number): Uint8Array {
    const resolvedBpm = assertBpm(bpm ?? DEFAULT_BPM);
    if (this.events.length === 0) {
      throw new Error('Nahrávka neobsahuje žádné události k exportu');
    }
    const endTimeSec = Math.max(this.getEffectiveEndTimeSec(), this.lastEventTimeSec);
    const exportEvents = this.buildExportEvents(endTimeSec);
    return encodeStandardMidiFile(resolvedBpm, exportEvents, endTimeSec);
  }

  private startSession(nowMs: number): void {
    this.recording = true;
    this.startedAtMs = nowMs;
    this.stoppedDurationSec = null;
    this.lastEventTimeSec = 0;
    this.events = [];
  }

  private computeEventTimeSec(nowMs: number): number {
    if (this.startedAtMs === null) {
      throw new Error('Nahrávání nemá platný počáteční čas');
    }
    if (nowMs < this.startedAtMs) {
      throw new RangeError('Čas události nesmí být před začátkem nahrávání');
    }
    return (nowMs - this.startedAtMs) / 1000;
  }

  private appendEvent(event: MidiRecordedEvent): void {
    if (event.timeSec < this.lastEventTimeSec) {
      throw new RangeError(
        `Čas událostí musí být vzestupný (${String(event.timeSec)} s < ${String(
          this.lastEventTimeSec,
        )} s)`,
      );
    }
    this.lastEventTimeSec = event.timeSec;
    this.events = [...this.events, event];
  }

  private getEffectiveEndTimeSec(): number {
    if (this.stoppedDurationSec !== null) {
      return this.stoppedDurationSec;
    }
    if (this.startedAtMs !== null && this.recording) {
      return this.getDurationSec();
    }
    return 0;
  }

  private buildSequencePedalEvents(durationSec: number): SequencePedalEvent[] {
    const pedalEvents: SequencePedalEvent[] = [];
    let lastValue = 0;

    for (const event of this.events) {
      if (event.type !== 'sustain') {
        continue;
      }
      if (pedalEvents.length > 0 && event.value === lastValue) {
        continue;
      }
      pedalEvents.push({
        timeSec: Math.min(event.timeSec, durationSec),
        pedal: 'sustain',
        value: event.value,
      });
      lastValue = event.value;
    }

    if (lastValue >= SUSTAIN_THRESHOLD) {
      pedalEvents.push({
        timeSec: durationSec,
        pedal: 'sustain',
        value: 0,
      });
    }

    return pedalEvents;
  }

  private buildExportEvents(endTimeSec: number): readonly MidiRecordedEvent[] {
    let active: readonly ActiveOnset[] = [];
    let sustainValue = 0;
    for (const event of this.events) {
      if (event.type === 'noteOn') {
        active = [
          ...active,
          { midi: event.midi, velocity: event.velocity, timeSec: event.timeSec },
        ];
      } else if (event.type === 'noteOff') {
        const releaseIndex = findActiveOnsetIndex(active, event.midi);
        if (releaseIndex >= 0) {
          active = active.filter((_, index) => index !== releaseIndex);
        }
      } else {
        sustainValue = event.value;
      }
    }

    let exportEvents: readonly MidiRecordedEvent[] = this.events;
    for (const onset of active) {
      exportEvents = [
        ...exportEvents,
        {
          type: 'noteOff',
          midi: onset.midi,
          timeSec: Math.max(endTimeSec, onset.timeSec),
        },
      ];
    }
    if (sustainValue >= SUSTAIN_THRESHOLD) {
      exportEvents = [
        ...exportEvents,
        { type: 'sustain', value: 0, timeSec: endTimeSec },
      ];
    }
    return exportEvents;
  }
}

export function createMidiSessionRecorder(
  options: MidiSessionRecorderOptions = {},
): AutoRecordMidiSessionRecorder {
  return new MidiSessionRecorderImpl(options);
}
