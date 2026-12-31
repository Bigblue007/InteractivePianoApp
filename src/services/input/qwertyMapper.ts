import { z } from 'zod';
import type { MidiEvent } from '../midi/ports/MidiProvider';
import {
  isInteractiveControlElement,
  isTextInputElement,
  MODAL_SELECTOR,
  OPEN_MENU_SELECTOR,
} from './stageFocusGuard';

export const QwertyMappingConfigSchema = z.object({
  enabled: z.boolean(),
  baseOctave: z.number().int().min(1).max(6),
  defaultVelocity: z.number().int().min(1).max(127),
  shiftVelocityBoost: z.number().int().min(0).max(40),
});

export type QwertyMappingConfig = z.infer<typeof QwertyMappingConfigSchema>;

export const QWERTY_CONFIG_STORAGE_KEY = 'harmonia:qwerty-config:v1';

export const DEFAULT_QWERTY_MAPPING_CONFIG: QwertyMappingConfig = parseQwertyMappingConfig({
  enabled: true,
  baseOctave: 4,
  defaultVelocity: 100,
  shiftVelocityBoost: 20,
});

function getQwertyStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredQwertyMappingConfig(): QwertyMappingConfig {
  const storage = getQwertyStorage();
  if (!storage) {
    return { ...DEFAULT_QWERTY_MAPPING_CONFIG };
  }
  const raw = storage.getItem(QWERTY_CONFIG_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_QWERTY_MAPPING_CONFIG };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = QwertyMappingConfigSchema.safeParse(parsedJson);
    if (!result.success) {
      return { ...DEFAULT_QWERTY_MAPPING_CONFIG };
    }
    return result.data;
  } catch {
    return { ...DEFAULT_QWERTY_MAPPING_CONFIG };
  }
}

export function saveQwertyMappingConfig(config: QwertyMappingConfig): void {
  const storage = getQwertyStorage();
  if (!storage) {
    return;
  }
  const valid = parseQwertyMappingConfig(config);
  try {
    storage.setItem(QWERTY_CONFIG_STORAGE_KEY, JSON.stringify(valid));
  } catch {
    // Ignorujeme chyby kvóty/nedostupného localStorage mimo kritickou cestu
  }
}

export const QWERTY_CHANNEL = 0;
export const QWERTY_SUSTAIN_VALUE = 127;

export interface QwertyKeyBinding {
  readonly code: string;
  readonly semitoneOffset: number;
}

export const QWERTY_KEY_BINDINGS: readonly QwertyKeyBinding[] = Object.freeze([
  { code: 'KeyZ', semitoneOffset: 0 },
  { code: 'KeyS', semitoneOffset: 1 },
  { code: 'KeyX', semitoneOffset: 2 },
  { code: 'KeyD', semitoneOffset: 3 },
  { code: 'KeyC', semitoneOffset: 4 },
  { code: 'KeyV', semitoneOffset: 5 },
  { code: 'KeyG', semitoneOffset: 6 },
  { code: 'KeyB', semitoneOffset: 7 },
  { code: 'KeyH', semitoneOffset: 8 },
  { code: 'KeyN', semitoneOffset: 9 },
  { code: 'KeyJ', semitoneOffset: 10 },
  { code: 'KeyM', semitoneOffset: 11 },
  { code: 'KeyQ', semitoneOffset: 12 },
  { code: 'Digit2', semitoneOffset: 13 },
  { code: 'KeyW', semitoneOffset: 14 },
  { code: 'Digit3', semitoneOffset: 15 },
  { code: 'KeyE', semitoneOffset: 16 },
  { code: 'KeyR', semitoneOffset: 17 },
  { code: 'Digit5', semitoneOffset: 18 },
  { code: 'KeyT', semitoneOffset: 19 },
  { code: 'Digit6', semitoneOffset: 20 },
  { code: 'KeyY', semitoneOffset: 21 },
  { code: 'Digit7', semitoneOffset: 22 },
  { code: 'KeyU', semitoneOffset: 23 },
]);

const SEMITONE_OFFSET_BY_CODE: ReadonlyMap<string, number> = new Map(
  QWERTY_KEY_BINDINGS.map((binding) => [binding.code, binding.semitoneOffset]),
);

const SUSTAIN_KEY_CODE = 'Space';
const MAX_OCTAVE_OFFSET = 3;
const OCTAVE_SEMITONES = 12;
const QWERTY_SPAN_SEMITONES = 23;
const MAX_VELOCITY = 127;

const BLOCKED_CONTAINER_SELECTOR = `${MODAL_SELECTOR}, ${OPEN_MENU_SELECTOR}`;

export interface QwertyKeyEventLike {
  readonly code: string;
  readonly repeat?: boolean;
  readonly timeStamp: number;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  readonly target?: EventTarget | null;
}

export interface QwertyEnvironment {
  shouldIgnoreTarget(target: EventTarget | null): boolean;
  isModalOpen(): boolean;
}

export type QwertyEventHandler = (event: MidiEvent) => void;

export interface QwertyMappedRange {
  readonly lowMidi: number;
  readonly highMidi: number;
}

export function parseQwertyMappingConfig(input: unknown): QwertyMappingConfig {
  const result = QwertyMappingConfigSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná konfigurace QWERTY mapování: ${details}`);
  }
  return result.data;
}

function assertBaseOctave(baseOctave: number): void {
  if (!Number.isInteger(baseOctave) || baseOctave < 1 || baseOctave > 6) {
    throw new RangeError(
      `Neplatná základní oktáva QWERTY: ${String(baseOctave)} (povoleno 1..6)`,
    );
  }
}

function assertOctaveOffset(octaveOffset: number): void {
  if (
    !Number.isInteger(octaveOffset) ||
    octaveOffset < -MAX_OCTAVE_OFFSET ||
    octaveOffset > MAX_OCTAVE_OFFSET
  ) {
    throw new RangeError(
      `Neplatný posun oktáv QWERTY: ${String(octaveOffset)} (povoleno -${String(
        MAX_OCTAVE_OFFSET,
      )}..${String(MAX_OCTAVE_OFFSET)})`,
    );
  }
}

function computeMappedRange(baseOctave: number, octaveOffset: number): QwertyMappedRange {
  assertBaseOctave(baseOctave);
  assertOctaveOffset(octaveOffset);
  const lowMidi = (baseOctave + 1) * OCTAVE_SEMITONES + octaveOffset * OCTAVE_SEMITONES;
  const highMidi = lowMidi + QWERTY_SPAN_SEMITONES;
  if (lowMidi < 0 || highMidi > 127) {
    throw new RangeError(
      `QWERTY rozsah ${String(lowMidi)}..${String(highMidi)} je mimo MIDI rozsah 0..127`,
    );
  }
  return { lowMidi, highMidi };
}

function readTimestamp(event: QwertyKeyEventLike): number {
  if (!Number.isFinite(event.timeStamp) || event.timeStamp < 0) {
    throw new RangeError(
      `QWERTY timestamp musí být nezáporné konečné číslo (získáno: ${String(event.timeStamp)})`,
    );
  }
  return event.timeStamp;
}

function assertTimestamp(timestampMs: number): number {
  if (!Number.isFinite(timestampMs) || timestampMs < 0) {
    throw new RangeError(
      `QWERTY timestamp musí být nezáporné konečné číslo (získáno: ${String(timestampMs)})`,
    );
  }
  return timestampMs;
}

export function resolveQwertyMidi(
  code: string,
  baseOctave: number,
  octaveOffset: number = 0,
): number | null {
  const semitoneOffset = SEMITONE_OFFSET_BY_CODE.get(code);
  if (semitoneOffset === undefined) {
    assertBaseOctave(baseOctave);
    assertOctaveOffset(octaveOffset);
    return null;
  }
  const range = computeMappedRange(baseOctave, octaveOffset);
  return range.lowMidi + semitoneOffset;
}

export function createBrowserQwertyEnvironment(): QwertyEnvironment {
  return {
    shouldIgnoreTarget(target: EventTarget | null): boolean {
      if (target === null || typeof target !== 'object') {
        return false;
      }
      if (isTextInputElement(target)) {
        return true;
      }
      const closest: unknown = Reflect.get(target, 'closest');
      if (typeof closest === 'function') {
        const match: unknown = Reflect.apply(closest, target, [BLOCKED_CONTAINER_SELECTOR]);
        if (match !== null && match !== undefined) {
          return true;
        }
      }
      return false;
    },
    isModalOpen(): boolean {
      if (typeof document === 'undefined') {
        return false;
      }
      return document.querySelector(BLOCKED_CONTAINER_SELECTOR) !== null;
    },
  };
}

export class QwertyMapper {
  private config: QwertyMappingConfig;
  private octaveOffset = 0;
  private sustainActive = false;
  private readonly activeNotes = new Map<string, number>();
  private readonly listeners = new Set<QwertyEventHandler>();
  private readonly environment: QwertyEnvironment;

  constructor(
    configInput: unknown = DEFAULT_QWERTY_MAPPING_CONFIG,
    environment: QwertyEnvironment = createBrowserQwertyEnvironment(),
  ) {
    this.config = parseQwertyMappingConfig(configInput);
    this.environment = environment;
  }

  getConfig(): QwertyMappingConfig {
    return { ...this.config };
  }

  setConfig(configInput: unknown): void {
    this.config = parseQwertyMappingConfig(configInput);
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  getOctaveOffset(): number {
    return this.octaveOffset;
  }

  getMappedRange(): QwertyMappedRange {
    return computeMappedRange(this.config.baseOctave, this.octaveOffset);
  }

  setOctaveOffset(octaveOffset: number): void {
    computeMappedRange(this.config.baseOctave, octaveOffset);
    this.octaveOffset = octaveOffset;
  }

  shiftOctave(delta: number): void {
    if (!Number.isInteger(delta)) {
      throw new RangeError(`Posun oktáv musí být celé číslo (získáno: ${String(delta)})`);
    }
    this.setOctaveOffset(this.octaveOffset + delta);
  }

  getActiveNotes(): readonly number[] {
    return Array.from(this.activeNotes.values());
  }

  isSustainActive(): boolean {
    return this.sustainActive;
  }

  onEvent(handler: QwertyEventHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  handleKeyDown(event: QwertyKeyEventLike): boolean {
    const timestampMs = readTimestamp(event);
    if (!this.config.enabled || event.repeat === true) {
      return false;
    }
    if (event.ctrlKey === true || event.metaKey === true || event.altKey === true) {
      return false;
    }
    if (
      this.environment.isModalOpen() ||
      this.environment.shouldIgnoreTarget(event.target ?? null)
    ) {
      return false;
    }

    if (event.code === SUSTAIN_KEY_CODE) {
      if (isInteractiveControlElement(event.target ?? null)) {
        return false;
      }
      if (this.sustainActive) {
        return false;
      }
      this.sustainActive = true;
      this.emit({
        type: 'pedal',
        channel: QWERTY_CHANNEL,
        pedal: 'sustain',
        value: QWERTY_SUSTAIN_VALUE,
        active: true,
        timestampMs,
      });
      return true;
    }

    const semitoneOffset = SEMITONE_OFFSET_BY_CODE.get(event.code);
    if (semitoneOffset === undefined) {
      return false;
    }
    if (this.activeNotes.has(event.code)) {
      return false;
    }
    const range = computeMappedRange(this.config.baseOctave, this.octaveOffset);
    const midi = range.lowMidi + semitoneOffset;
    const boostedVelocity =
      event.shiftKey === true
        ? this.config.defaultVelocity + this.config.shiftVelocityBoost
        : this.config.defaultVelocity;
    const velocity = Math.min(MAX_VELOCITY, boostedVelocity);
    this.activeNotes.set(event.code, midi);
    this.emit({
      type: 'noteOn',
      channel: QWERTY_CHANNEL,
      note: midi,
      velocity,
      timestampMs,
    });
    return true;
  }

  handleKeyUp(event: QwertyKeyEventLike): boolean {
    const timestampMs = readTimestamp(event);
    if (event.repeat === true) {
      return false;
    }

    if (event.code === SUSTAIN_KEY_CODE) {
      if (!this.sustainActive) {
        return false;
      }
      this.sustainActive = false;
      this.emit({
        type: 'pedal',
        channel: QWERTY_CHANNEL,
        pedal: 'sustain',
        value: 0,
        active: false,
        timestampMs,
      });
      return true;
    }

    const midi = this.activeNotes.get(event.code);
    if (midi === undefined) {
      return false;
    }
    this.activeNotes.delete(event.code);
    this.emit({
      type: 'noteOff',
      channel: QWERTY_CHANNEL,
      note: midi,
      timestampMs,
    });
    return true;
  }

  handleBlur(timestampMs: number): void {
    const timestamp = assertTimestamp(timestampMs);
    if (this.sustainActive) {
      this.sustainActive = false;
      this.emit({
        type: 'pedal',
        channel: QWERTY_CHANNEL,
        pedal: 'sustain',
        value: 0,
        active: false,
        timestampMs: timestamp,
      });
    }
    const heldEntries = Array.from(this.activeNotes.entries());
    this.activeNotes.clear();
    for (const [, midi] of heldEntries) {
      this.emit({
        type: 'noteOff',
        channel: QWERTY_CHANNEL,
        note: midi,
        timestampMs: timestamp,
      });
    }
  }

  private emit(event: MidiEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
