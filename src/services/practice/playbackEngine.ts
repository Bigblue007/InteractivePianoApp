import {
  createKeyboardRangeAdapter,
  type KeyboardRangeAdapter,
} from '../input/keyboardRangeAdapter';
import {
  KeyboardRangePresetSchema,
  type KeyboardRangePreset,
} from '../visual/schemas/visualConfig.schema';
import {
  parseNoteSequence,
  parsePracticeHandFilter,
  type NoteSequence,
  type PracticeHandFilter,
  type SequenceNote,
  type SequencePedalEvent,
  type SequencePedalType,
} from './schemas/noteSequence.schema';

export const MIN_TEMPO_MULTIPLIER = 0.25;
export const MAX_TEMPO_MULTIPLIER = 2.0;
export const DEFAULT_WAIT_TOLERANCE_MS = 150;

export interface PlaybackAudioSink {
  noteOn(midi: number, velocity: number, timestampMs?: number): void;
  noteOff(midi: number, timestampMs?: number): void;
  setPedal?(pedal: SequencePedalType, value: number): void;
}

export type PlaybackStatus = 'stopped' | 'playing' | 'paused';

export interface WaitTargetNote {
  readonly noteId: string;
  readonly originalMidi: number;
  readonly requiredMidi: number;
  readonly matched: boolean;
}

export interface PlaybackWaitState {
  readonly active: boolean;
  readonly timeSec: number;
  readonly notes: readonly WaitTargetNote[];
}

export interface WaitInputResult {
  readonly matched: boolean;
  readonly waitCompleted: boolean;
  readonly matchedNoteIds: readonly string[];
}

export interface PlaybackLoop {
  readonly a: number;
  readonly b: number;
}

export interface PlaybackEngineOptions {
  readonly audioSink?: PlaybackAudioSink;
  readonly tempoMultiplier?: number;
  readonly handFilter?: PracticeHandFilter;
  readonly waitMode?: boolean;
  readonly waitToleranceMs?: number;
  readonly keyboardRange?: KeyboardRangePreset;
  readonly autoPlayPracticedHand?: boolean;
}

export interface PlaybackStateSnapshot {
  readonly status: PlaybackStatus;
  readonly isPlaying: boolean;
  readonly isWaiting: boolean;
  readonly positionSec: number;
  readonly durationSec: number;
  readonly tempoMultiplier: number;
  readonly handFilter: PracticeHandFilter;
  readonly waitMode: boolean;
  readonly waitToleranceMs: number;
  readonly loopA: number | null;
  readonly loopB: number | null;
  readonly activeAutoNoteIds: readonly string[];
  readonly waitTarget: PlaybackWaitState | null;
}

type TimelineEvent =
  | {
      readonly timeSec: number;
      readonly kind: 'noteOn' | 'noteOff';
      readonly note: SequenceNote;
    }
  | {
      readonly timeSec: number;
      readonly kind: 'pedal';
      readonly pedalEvent: SequencePedalEvent;
    };

interface WaitPlanNote {
  readonly noteId: string;
  readonly originalMidi: number;
  readonly requiredMidi: number;
}

interface PendingWaitTarget {
  readonly timeSec: number;
  readonly notes: readonly WaitPlanNote[];
  readonly matchedNoteIds: Set<string>;
}

const KIND_ORDER: Readonly<Record<TimelineEvent['kind'], number>> = {
  noteOff: 0,
  pedal: 1,
  noteOn: 2,
};

const LOOP_SAFETY_LIMIT = 10000;

function assertTempoMultiplier(value: number): number {
  if (
    !Number.isFinite(value) ||
    value < MIN_TEMPO_MULTIPLIER ||
    value > MAX_TEMPO_MULTIPLIER
  ) {
    throw new RangeError(
      `Neplatná rychlost přehrávání: ${String(value)} (povoleno ${String(
        MIN_TEMPO_MULTIPLIER,
      )}..${String(MAX_TEMPO_MULTIPLIER)}×)`,
    );
  }
  return value;
}

function assertWaitToleranceMs(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 10000) {
    throw new RangeError(
      `Neplatná tolerance Wait Mode: ${String(value)} ms (povoleno 0..10000)`,
    );
  }
  return value;
}

function assertKeyboardRange(input: unknown): KeyboardRangePreset {
  const result = KeyboardRangePresetSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatný rozsah klaviatury pro Wait Mode: ${String(input)}`);
  }
  return result.data;
}

function assertMidiNote(midi: number): void {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
    throw new RangeError(`Neplatné MIDI číslo noty: ${String(midi)} (povoleno 0..127)`);
  }
}

function buildTimeline(sequence: NoteSequence): readonly TimelineEvent[] {
  const noteEvents: TimelineEvent[] = sequence.notes.flatMap((note): TimelineEvent[] => [
    { timeSec: note.startSec, kind: 'noteOn', note },
    { timeSec: note.startSec + note.durationSec, kind: 'noteOff', note },
  ]);
  const pedalEvents: TimelineEvent[] = (sequence.pedalEvents ?? []).map((pedalEvent) => ({
    timeSec: pedalEvent.timeSec,
    kind: 'pedal',
    pedalEvent,
  }));
  return [...noteEvents, ...pedalEvents].sort((left, right) => {
    if (left.timeSec !== right.timeSec) {
      return left.timeSec - right.timeSec;
    }
    const kindDifference = KIND_ORDER[left.kind] - KIND_ORDER[right.kind];
    if (kindDifference !== 0) {
      return kindDifference;
    }
    if (left.kind === 'pedal' && right.kind === 'pedal') {
      return left.pedalEvent.value - right.pedalEvent.value;
    }
    if (left.kind !== 'pedal' && right.kind !== 'pedal') {
      if (left.note.midi !== right.note.midi) {
        return left.note.midi - right.note.midi;
      }
      return left.note.id.localeCompare(right.note.id);
    }
    return 0;
  });
}

export class PlaybackEngine {
  private sequence: NoteSequence | null = null;
  private timeline: readonly TimelineEvent[] = [];
  private eventIndex = 0;
  private positionSec = 0;
  private status: PlaybackStatus = 'stopped';
  private tempoMultiplier: number;
  private handFilter: PracticeHandFilter;
  private waitMode: boolean;
  private waitToleranceMs: number;
  private loopA: number | null = null;
  private loopB: number | null = null;
  private readonly autoPlayPracticedHand: boolean;
  private readonly audioSink: PlaybackAudioSink | null;
  private readonly rangeAdapter: KeyboardRangeAdapter;
  private readonly soundingAutoNotes = new Map<string, SequenceNote>();
  private readonly preMatchedNoteIds = new Set<string>();
  private activeSustainValue = 0;
  private waitTarget: PendingWaitTarget | null = null;

  constructor(options: PlaybackEngineOptions = {}) {
    this.audioSink = options.audioSink ?? null;
    this.tempoMultiplier = assertTempoMultiplier(options.tempoMultiplier ?? 1);
    this.handFilter = parsePracticeHandFilter(options.handFilter ?? 'both');
    this.waitMode = options.waitMode ?? false;
    this.waitToleranceMs = assertWaitToleranceMs(
      options.waitToleranceMs ?? DEFAULT_WAIT_TOLERANCE_MS,
    );
    this.autoPlayPracticedHand = options.autoPlayPracticedHand ?? false;
    const keyboardRange = assertKeyboardRange(options.keyboardRange ?? 88);
    this.rangeAdapter = createKeyboardRangeAdapter(keyboardRange, 'octave-fold');
  }

  loadSequence(sequenceInput: unknown): void {
    const sequence = parseNoteSequence(sequenceInput);
    this.releaseAllAutoNotes();
    this.sequence = sequence;
    this.timeline = buildTimeline(sequence);
    this.eventIndex = 0;
    this.positionSec = 0;
    this.status = 'stopped';
    this.loopA = null;
    this.loopB = null;
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
  }

  unloadSequence(): void {
    this.releaseAllAutoNotes();
    this.sequence = null;
    this.timeline = [];
    this.eventIndex = 0;
    this.positionSec = 0;
    this.status = 'stopped';
    this.loopA = null;
    this.loopB = null;
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
  }

  getSequence(): NoteSequence | null {
    return this.sequence;
  }

  getDurationSec(): number {
    return this.sequence?.durationSec ?? 0;
  }

  getPositionSec(): number {
    return this.positionSec;
  }

  getStatus(): PlaybackStatus {
    return this.status;
  }

  isPlaying(): boolean {
    return this.status === 'playing';
  }

  isWaiting(): boolean {
    return this.waitTarget !== null;
  }

  getTempoMultiplier(): number {
    return this.tempoMultiplier;
  }

  getHandFilter(): PracticeHandFilter {
    return this.handFilter;
  }

  isWaitMode(): boolean {
    return this.waitMode;
  }

  getWaitToleranceMs(): number {
    return this.waitToleranceMs;
  }

  getLoop(): PlaybackLoop | null {
    if (this.loopA === null || this.loopB === null) {
      return null;
    }
    return { a: this.loopA, b: this.loopB };
  }

  getWaitState(): PlaybackWaitState | null {
    const target = this.waitTarget;
    if (!target) {
      return null;
    }
    return {
      active: true,
      timeSec: target.timeSec,
      notes: target.notes.map((note) => ({
        noteId: note.noteId,
        originalMidi: note.originalMidi,
        requiredMidi: note.requiredMidi,
        matched: target.matchedNoteIds.has(note.noteId),
      })),
    };
  }

  getState(): PlaybackStateSnapshot {
    return {
      status: this.status,
      isPlaying: this.status === 'playing',
      isWaiting: this.waitTarget !== null,
      positionSec: this.positionSec,
      durationSec: this.getDurationSec(),
      tempoMultiplier: this.tempoMultiplier,
      handFilter: this.handFilter,
      waitMode: this.waitMode,
      waitToleranceMs: this.waitToleranceMs,
      loopA: this.loopA,
      loopB: this.loopB,
      activeAutoNoteIds: Array.from(this.soundingAutoNotes.keys()),
      waitTarget: this.getWaitState(),
    };
  }

  play(): void {
    if (!this.sequence) {
      throw new Error('Nelze spustit přehrávání bez načtené sekvence');
    }
    if (this.status === 'playing') {
      return;
    }
    if (this.positionSec >= this.sequence.durationSec) {
      this.releaseAllAutoNotes();
      this.waitTarget = null;
      this.preMatchedNoteIds.clear();
      this.positionSec = 0;
      this.eventIndex = 0;
    }
    this.status = 'playing';
    this.syncSustainForPosition(this.positionSec);
    this.advanceTo(this.positionSec);
    if (!this.waitTarget && this.positionSec >= this.sequence.durationSec) {
      this.finishPlayback();
    }
  }

  pause(): void {
    if (this.status !== 'playing') {
      return;
    }
    this.releaseAllAutoNotes();
    this.status = 'paused';
  }

  stop(): void {
    this.releaseAllAutoNotes();
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
    this.positionSec = 0;
    this.eventIndex = 0;
    this.status = 'stopped';
  }

  seek(positionSec: number): void {
    if (!this.sequence) {
      throw new Error('Nelze provést seek bez načtené sekvence');
    }
    if (
      !Number.isFinite(positionSec) ||
      positionSec < 0 ||
      positionSec > this.sequence.durationSec
    ) {
      throw new RangeError(
        `Neplatná pozice přehrávání: ${String(positionSec)} (povoleno 0..${String(
          this.sequence.durationSec,
        )})`,
      );
    }
    this.releaseAllAutoNotes();
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
    this.positionSec = positionSec;
    this.eventIndex = this.findEventIndexAtOrAfter(positionSec);
    if (this.status === 'playing') {
      this.syncSustainForPosition(positionSec);
      this.advanceTo(positionSec);
      if (!this.waitTarget && this.positionSec >= this.sequence.durationSec) {
        this.finishPlayback();
      }
    }
  }

  update(deltaSec: number): void {
    if (!Number.isFinite(deltaSec) || deltaSec < 0) {
      throw new RangeError(
        `Neplatný časový krok přehrávání: ${String(deltaSec)} (musí být nezáporné číslo)`,
      );
    }
    if (!this.sequence || this.status !== 'playing' || this.waitTarget) {
      return;
    }
    if (deltaSec === 0) {
      return;
    }
    if (this.loopA !== null && this.loopB !== null) {
      this.advanceWithinLoop(deltaSec * this.tempoMultiplier);
      return;
    }
    const targetPosition = this.positionSec + deltaSec * this.tempoMultiplier;
    if (targetPosition >= this.sequence.durationSec) {
      this.advanceTo(this.sequence.durationSec);
      if (!this.waitTarget) {
        this.finishPlayback();
      }
    } else {
      this.advanceTo(targetPosition);
    }
  }

  setTempoMultiplier(multiplier: number): void {
    this.tempoMultiplier = assertTempoMultiplier(multiplier);
  }

  setHandFilter(filter: PracticeHandFilter): void {
    const nextFilter = parsePracticeHandFilter(filter);
    if (nextFilter === this.handFilter) {
      return;
    }
    this.handFilter = nextFilter;
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
  }

  setWaitMode(enabled: boolean): void {
    if (typeof enabled !== 'boolean') {
      throw new TypeError(`Wait Mode musí být boolean (získáno: ${String(enabled)})`);
    }
    this.waitMode = enabled;
    if (enabled) {
      this.releaseAutoSustain();
    } else {
      this.waitTarget = null;
      this.preMatchedNoteIds.clear();
      if (this.status === 'playing') {
        this.syncSustainForPosition(this.positionSec);
      }
    }
  }

  setWaitToleranceMs(toleranceMs: number): void {
    this.waitToleranceMs = assertWaitToleranceMs(toleranceMs);
  }

  setLoop(a: number | null, b: number | null): void {
    if (a === null || b === null) {
      if (a !== null || b !== null) {
        throw new Error('A-B smyčka vyžaduje obě meze nebo obě null');
      }
      this.loopA = null;
      this.loopB = null;
      return;
    }
    if (!this.sequence) {
      throw new Error('Nelze nastavit A-B smyčku bez načtené sekvence');
    }
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      throw new RangeError('Meze A-B smyčky musí být konečná čísla');
    }
    if (a < 0 || b <= a || b > this.sequence.durationSec) {
      throw new RangeError(
        `Neplatná A-B smyčka: ${String(a)}..${String(b)} (sekvence 0..${String(
          this.sequence.durationSec,
        )})`,
      );
    }
    this.loopA = a;
    this.loopB = b;
    if (this.positionSec > b) {
      this.seek(a);
    }
  }

  clearLoop(): void {
    this.loopA = null;
    this.loopB = null;
  }

  handleUserNoteOn(midi: number): WaitInputResult {
    assertMidiNote(midi);
    const noMatch: WaitInputResult = {
      matched: false,
      waitCompleted: false,
      matchedNoteIds: [],
    };
    if (!this.sequence || this.status !== 'playing' || !this.waitMode) {
      return noMatch;
    }

    if (this.waitTarget) {
      const target = this.waitTarget;
      const matchedIds: string[] = [];
      for (const plan of target.notes) {
        if (target.matchedNoteIds.has(plan.noteId)) {
          continue;
        }
        if (plan.originalMidi === midi || plan.requiredMidi === midi) {
          target.matchedNoteIds.add(plan.noteId);
          matchedIds.push(plan.noteId);
        }
      }
      if (matchedIds.length === 0) {
        return noMatch;
      }
      const completed = target.matchedNoteIds.size === target.notes.length;
      if (completed) {
        this.waitTarget = null;
      }
      return { matched: true, waitCompleted: completed, matchedNoteIds: matchedIds };
    }

    const toleranceSec = (this.waitToleranceMs / 1000) * this.tempoMultiplier;
    const nextIndex = this.findNextPracticedNoteOnIndex();
    if (nextIndex < 0) {
      return noMatch;
    }
    const nextEvent = this.timeline[nextIndex];
    if (!nextEvent) {
      return noMatch;
    }
    const deltaSec = nextEvent.timeSec - this.positionSec;
    if (deltaSec < -0.000001 || deltaSec > toleranceSec + 0.000001) {
      return noMatch;
    }
    const group = this.collectPracticedGroupAt(nextEvent.timeSec);
    const matchedIds: string[] = [];
    for (const plan of group) {
      if (this.preMatchedNoteIds.has(plan.noteId)) {
        continue;
      }
      if (plan.originalMidi === midi || plan.requiredMidi === midi) {
        this.preMatchedNoteIds.add(plan.noteId);
        matchedIds.push(plan.noteId);
      }
    }
    if (matchedIds.length === 0) {
      return noMatch;
    }
    return { matched: true, waitCompleted: false, matchedNoteIds: matchedIds };
  }

  dispose(): void {
    this.stop();
    this.sequence = null;
    this.timeline = [];
    this.loopA = null;
    this.loopB = null;
  }

  private isPracticed(note: SequenceNote): boolean {
    return this.handFilter === 'both' || note.hand === this.handFilter;
  }

  private planWaitNote(note: SequenceNote): WaitPlanNote {
    return {
      noteId: note.id,
      originalMidi: note.midi,
      requiredMidi: this.rangeAdapter.mapNote(note.midi).mappedMidi,
    };
  }

  private collectPracticedGroupAt(timeSec: number): readonly WaitPlanNote[] {
    const plans: WaitPlanNote[] = [];
    const seenNoteIds = new Set<string>();
    for (const event of this.timeline) {
      if (
        event.timeSec === timeSec &&
        event.kind === 'noteOn' &&
        this.isPracticed(event.note) &&
        !seenNoteIds.has(event.note.id)
      ) {
        seenNoteIds.add(event.note.id);
        plans.push(this.planWaitNote(event.note));
      }
    }
    return plans;
  }

  private findNextPracticedNoteOnIndex(): number {
    for (let index = this.eventIndex; index < this.timeline.length; index += 1) {
      const event = this.timeline[index];
      if (!event) {
        return -1;
      }
      if (event.kind === 'noteOn' && this.isPracticed(event.note)) {
        const group = this.collectPracticedGroupAt(event.timeSec);
        if (!group.every((plan) => this.preMatchedNoteIds.has(plan.noteId))) {
          return index;
        }
      }
    }
    return -1;
  }

  private advanceTo(targetPositionSec: number): void {
    if (!this.sequence) {
      return;
    }
    const target = Math.min(targetPositionSec, this.sequence.durationSec);
    while (this.eventIndex < this.timeline.length) {
      const event = this.timeline[this.eventIndex];
      if (!event || event.timeSec > target) {
        break;
      }
      if (
        this.waitMode &&
        this.status === 'playing' &&
        event.kind === 'noteOn' &&
        this.isPracticed(event.note)
      ) {
        const group = this.collectPracticedGroupAt(event.timeSec);
        const allPreMatched = group.every((plan) => this.preMatchedNoteIds.has(plan.noteId));
        if (!allPreMatched) {
          this.positionSec = event.timeSec;
          this.enterWaitTarget(group, event.timeSec);
          this.consumeEventsAtOrBefore(event.timeSec);
          return;
        }
        for (const plan of group) {
          this.preMatchedNoteIds.delete(plan.noteId);
        }
        this.consumeEventsAtOrBefore(event.timeSec);
        continue;
      }
      this.processTimelineEvent(event);
      this.eventIndex += 1;
    }
    this.positionSec = target;
  }

  private consumeEventsAtOrBefore(timeSec: number): void {
    while (this.eventIndex < this.timeline.length) {
      const event = this.timeline[this.eventIndex];
      if (!event || event.timeSec > timeSec) {
        break;
      }
      if (!(event.kind === 'noteOn' && this.isPracticed(event.note))) {
        this.processTimelineEvent(event);
      }
      this.eventIndex += 1;
    }
  }

  private enterWaitTarget(group: readonly WaitPlanNote[], timeSec: number): void {
    const matchedNoteIds = new Set<string>();
    for (const plan of group) {
      if (this.preMatchedNoteIds.has(plan.noteId)) {
        matchedNoteIds.add(plan.noteId);
        this.preMatchedNoteIds.delete(plan.noteId);
      }
    }
    this.waitTarget = { timeSec, notes: group, matchedNoteIds };
  }

  private processTimelineEvent(event: TimelineEvent): void {
    if (event.kind === 'pedal') {
      if (!this.waitMode) {
        this.applyAutoSustain(event.pedalEvent.value);
      }
      return;
    }
    if (event.kind === 'noteOn') {
      if (!this.isPracticed(event.note)) {
        this.startAutoNote(event.note);
        return;
      }
      if (!this.waitMode && this.autoPlayPracticedHand) {
        this.startAutoNote(event.note);
      }
      return;
    }
    this.releaseAutoNote(event.note.id);
  }

  private applyAutoSustain(value: number): void {
    if (this.activeSustainValue === value) {
      return;
    }
    this.activeSustainValue = value;
    this.audioSink?.setPedal?.('sustain', value);
  }

  private releaseAutoSustain(): void {
    if (this.activeSustainValue === 0) {
      return;
    }
    this.activeSustainValue = 0;
    this.audioSink?.setPedal?.('sustain', 0);
  }

  private syncSustainForPosition(positionSec: number): void {
    if (!this.sequence || this.waitMode) {
      this.releaseAutoSustain();
      return;
    }
    let resolvedValue = 0;
    for (const pedalEvent of this.sequence.pedalEvents ?? []) {
      if (pedalEvent.timeSec <= positionSec) {
        resolvedValue = pedalEvent.value;
      } else {
        break;
      }
    }
    this.applyAutoSustain(resolvedValue);
  }

  private startAutoNote(note: SequenceNote): void {
    if (this.soundingAutoNotes.has(note.id)) {
      return;
    }
    this.audioSink?.noteOn(note.midi, note.velocity);
    this.soundingAutoNotes.set(note.id, note);
  }

  private releaseAutoNote(noteId: string): void {
    const note = this.soundingAutoNotes.get(noteId);
    if (!note) {
      return;
    }
    this.soundingAutoNotes.delete(noteId);
    this.audioSink?.noteOff(note.midi);
  }

  private releaseAllAutoNotes(): void {
    this.releaseAutoSustain();
    const soundingNotes = Array.from(this.soundingAutoNotes.values());
    this.soundingAutoNotes.clear();
    for (const note of soundingNotes) {
      this.audioSink?.noteOff(note.midi);
    }
  }

  private advanceWithinLoop(amount: number): void {
    let remaining = amount;
    let iterations = 0;
    while (
      remaining > 0.0000000001 &&
      this.status === 'playing' &&
      this.waitTarget === null
    ) {
      iterations += 1;
      if (iterations > LOOP_SAFETY_LIMIT) {
        throw new Error('Přehrávání překročilo bezpečnostní limit průchodů A-B smyčkou');
      }
      const loopA = this.loopA;
      const loopB = this.loopB;
      if (loopA === null || loopB === null) {
        return;
      }
      const available = loopB - this.positionSec;
      if (available <= 0) {
        this.wrapLoop(loopA);
        continue;
      }
      if (remaining < available) {
        this.advanceTo(this.positionSec + remaining);
        remaining = 0;
        continue;
      }
      this.advanceTo(loopB);
      if (this.waitTarget) {
        return;
      }
      remaining -= available;
      this.wrapLoop(loopA);
    }
  }

  private wrapLoop(loopA: number): void {
    this.releaseAllAutoNotes();
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
    this.positionSec = loopA;
    this.eventIndex = this.findEventIndexAtOrAfter(loopA);
  }

  private findEventIndexAtOrAfter(positionSec: number): number {
    let low = 0;
    let high = this.timeline.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const event = this.timeline[middle];
      if (event && event.timeSec < positionSec) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  }

  private finishPlayback(): void {
    this.releaseAllAutoNotes();
    this.waitTarget = null;
    this.preMatchedNoteIds.clear();
    if (this.sequence) {
      this.positionSec = this.sequence.durationSec;
    }
    this.status = 'paused';
  }
}
