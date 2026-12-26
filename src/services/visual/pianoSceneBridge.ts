import type { PedalType } from '../audio/ports/AudioEngine';
import type { NoteSequence } from '../practice/schemas/noteSequence.schema';

export const MIDI_KEY_COUNT = 128;
export const DEFAULT_FREE_PLAY_RETENTION_MS = 12_000;
export const MAX_FREE_PLAY_LIVE_NOTES = 256;

export type StageRendererType = 'webgpu' | 'webgl' | 'unknown';

export interface StageRenderStats {
  readonly rendererType: StageRendererType;
  readonly fps: number;
  readonly frameTimeMs: number;
  readonly activeParticles: number;
}

export interface FreePlayLiveNote {
  readonly id: number;
  readonly midi: number;
  readonly velocity: number;
  readonly startMs: number;
  endMs: number | null;
}

export type NoteStrikeListener = (midi: number, velocity: number, timestampMs: number) => void;
export type RenderStatsListener = (stats: StageRenderStats) => void;

export interface PianoSceneBridge {
  readonly noteVelocities: Uint8Array;
  readonly noteOnTimestamps: Float64Array;
  readonly autoActiveNotes: Uint8Array;
  readonly freePlayLiveNotes: FreePlayLiveNote[];
  readonly pedals: {
    sustain: number;
    sostenuto: number;
    soft: number;
  };
  highlightedNotes: ReadonlySet<number>;
  waitTargetNotes: ReadonlySet<number>;
  activeSequence: NoteSequence | null;
  playbackTimeSec: number;
  noteOn(midi: number, velocity: number, timestampMs?: number, recordFreePlay?: boolean): void;
  noteOff(midi: number, timestampMs?: number): void;
  setAutoNote(midi: number, velocity: number): void;
  clearAutoNotes(): void;
  setPedal(pedal: PedalType, value: number): void;
  setHighlightedNotes(notes: Iterable<number>): void;
  setWaitTargetNotes(notes: Iterable<number>): void;
  setActiveSequence(sequence: NoteSequence | null): void;
  setPlaybackTimeSec(timeSec: number): void;
  pruneFreePlayNotes(nowMs: number, maxAgeMs?: number): void;
  clearFreePlayNotes(): void;
  clearAllNotes(timestampMs?: number): void;
  onNoteStrike(listener: NoteStrikeListener): () => void;
  onRenderStats(listener: RenderStatsListener): () => void;
  getRenderStats(): StageRenderStats;
  setRenderStats(stats: StageRenderStats): void;
}

function assertMidiNote(midi: number): void {
  if (!Number.isInteger(midi) || midi < 0 || midi >= MIDI_KEY_COUNT) {
    throw new RangeError(`Neplatné MIDI číslo noty: ${String(midi)} (povoleno 0..127)`);
  }
}

function assertVelocity(velocity: number): void {
  if (!Number.isInteger(velocity) || velocity < 1 || velocity > 127) {
    throw new RangeError(`Neplatná velocity: ${String(velocity)} (povoleno 1..127)`);
  }
}

function assertControlValue(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 127) {
    throw new RangeError(`Neplatná MIDI CC hodnota: ${String(value)} (povoleno 0..127)`);
  }
}

function resolveTimestampMs(timestampMs?: number): number {
  const value = timestampMs ?? performance.now();
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Neplatný timestamp: ${String(value)}`);
  }
  return value;
}

function buildValidatedNoteSet(notes: Iterable<number>): ReadonlySet<number> {
  const next = new Set<number>();
  for (const midi of notes) {
    assertMidiNote(midi);
    next.add(midi);
  }
  return next;
}

const DEFAULT_RENDER_STATS: StageRenderStats = {
  rendererType: 'unknown',
  fps: 0,
  frameTimeMs: 0,
  activeParticles: 0,
};

export class PianoSceneBridgeImpl implements PianoSceneBridge {
  readonly noteVelocities = new Uint8Array(MIDI_KEY_COUNT);
  readonly noteOnTimestamps = new Float64Array(MIDI_KEY_COUNT);
  readonly autoActiveNotes = new Uint8Array(MIDI_KEY_COUNT);
  readonly freePlayLiveNotes: FreePlayLiveNote[] = [];
  readonly pedals = {
    sustain: 0,
    sostenuto: 0,
    soft: 0,
  };

  highlightedNotes: ReadonlySet<number> = new Set();
  waitTargetNotes: ReadonlySet<number> = new Set();
  activeSequence: NoteSequence | null = null;
  playbackTimeSec = 0;

  private nextLiveNoteId = 1;
  private renderStats: StageRenderStats = { ...DEFAULT_RENDER_STATS };
  private readonly strikeListeners = new Set<NoteStrikeListener>();
  private readonly renderStatsListeners = new Set<RenderStatsListener>();

  noteOn(
    midi: number,
    velocity: number,
    timestampMs?: number,
    recordFreePlay: boolean = false,
  ): void {
    assertMidiNote(midi);
    assertVelocity(velocity);
    const nowMs = resolveTimestampMs(timestampMs);

    this.noteVelocities[midi] = velocity;
    this.noteOnTimestamps[midi] = nowMs;

    if (recordFreePlay) {
      this.pruneFreePlayNotes(nowMs);
      this.freePlayLiveNotes.push({
        id: this.nextLiveNoteId,
        midi,
        velocity,
        startMs: nowMs,
        endMs: null,
      });
      this.nextLiveNoteId += 1;
      this.enforceLiveNoteLimit();
    }

    this.emitStrike(midi, velocity, nowMs);
  }

  noteOff(midi: number, timestampMs?: number): void {
    assertMidiNote(midi);
    const nowMs = resolveTimestampMs(timestampMs);
    this.noteVelocities[midi] = 0;

    for (let index = 0; index < this.freePlayLiveNotes.length; index += 1) {
      const entry = this.freePlayLiveNotes[index];
      if (entry && entry.midi === midi && entry.endMs === null) {
        entry.endMs = Math.max(entry.startMs, nowMs);
        break;
      }
    }
  }

  setAutoNote(midi: number, velocity: number): void {
    assertMidiNote(midi);
    assertControlValue(velocity);
    this.autoActiveNotes[midi] = velocity;
    if (velocity > 0) {
      this.emitStrike(midi, velocity, performance.now());
    }
  }

  clearAutoNotes(): void {
    this.autoActiveNotes.fill(0);
  }

  setPedal(pedal: PedalType, value: number): void {
    assertControlValue(value);
    this.pedals[pedal] = value;
  }

  setHighlightedNotes(notes: Iterable<number>): void {
    this.highlightedNotes = buildValidatedNoteSet(notes);
  }

  setWaitTargetNotes(notes: Iterable<number>): void {
    this.waitTargetNotes = buildValidatedNoteSet(notes);
  }

  setActiveSequence(sequence: NoteSequence | null): void {
    this.activeSequence = sequence;
    if (sequence === null) {
      this.playbackTimeSec = 0;
      this.waitTargetNotes = new Set();
    }
  }

  setPlaybackTimeSec(timeSec: number): void {
    if (!Number.isFinite(timeSec) || timeSec < 0) {
      throw new RangeError(`Neplatný čas přehrávání: ${String(timeSec)}`);
    }
    this.playbackTimeSec = timeSec;
  }

  pruneFreePlayNotes(
    nowMs: number,
    maxAgeMs: number = DEFAULT_FREE_PLAY_RETENTION_MS,
  ): void {
    if (!Number.isFinite(nowMs) || nowMs < 0) {
      throw new RangeError(`Neplatný čas pro úklid not: ${String(nowMs)}`);
    }
    if (!Number.isFinite(maxAgeMs) || maxAgeMs < 0) {
      throw new RangeError(`Neplatné stáří not: ${String(maxAgeMs)}`);
    }

    const cutoffMs = nowMs - maxAgeMs;
    let writeIndex = 0;
    for (let readIndex = 0; readIndex < this.freePlayLiveNotes.length; readIndex += 1) {
      const entry = this.freePlayLiveNotes[readIndex];
      if (!entry) {
        continue;
      }
      if (entry.endMs === null || entry.endMs >= cutoffMs) {
        this.freePlayLiveNotes[writeIndex] = entry;
        writeIndex += 1;
      }
    }
    this.freePlayLiveNotes.length = writeIndex;
    this.enforceLiveNoteLimit();
  }

  clearFreePlayNotes(): void {
    this.freePlayLiveNotes.length = 0;
  }

  clearAllNotes(timestampMs?: number): void {
    const nowMs = resolveTimestampMs(timestampMs);
    this.noteVelocities.fill(0);
    this.noteOnTimestamps.fill(0);
    this.autoActiveNotes.fill(0);
    this.pedals.sustain = 0;
    this.pedals.sostenuto = 0;
    this.pedals.soft = 0;

    for (let index = 0; index < this.freePlayLiveNotes.length; index += 1) {
      const entry = this.freePlayLiveNotes[index];
      if (entry && entry.endMs === null) {
        entry.endMs = Math.max(entry.startMs, nowMs);
      }
    }
  }

  onNoteStrike(listener: NoteStrikeListener): () => void {
    this.strikeListeners.add(listener);
    return () => {
      this.strikeListeners.delete(listener);
    };
  }

  onRenderStats(listener: RenderStatsListener): () => void {
    this.renderStatsListeners.add(listener);
    return () => {
      this.renderStatsListeners.delete(listener);
    };
  }

  getRenderStats(): StageRenderStats {
    return { ...this.renderStats };
  }

  setRenderStats(stats: StageRenderStats): void {
    this.renderStats = {
      rendererType: stats.rendererType,
      fps: stats.fps,
      frameTimeMs: stats.frameTimeMs,
      activeParticles: stats.activeParticles,
    };
    const snapshot = { ...this.renderStats };
    for (const listener of this.renderStatsListeners) {
      listener(snapshot);
    }
  }

  private enforceLiveNoteLimit(): void {
    while (this.freePlayLiveNotes.length > MAX_FREE_PLAY_LIVE_NOTES) {
      this.freePlayLiveNotes.shift();
    }
  }

  private emitStrike(midi: number, velocity: number, timestampMs: number): void {
    for (const listener of this.strikeListeners) {
      listener(midi, velocity, timestampMs);
    }
  }
}

export function createPianoSceneBridge(): PianoSceneBridgeImpl {
  return new PianoSceneBridgeImpl();
}

export const pianoSceneBridge = createPianoSceneBridge();
