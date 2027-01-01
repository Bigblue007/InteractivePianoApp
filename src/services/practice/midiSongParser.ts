import { Chord, Note } from '@tonaljs/tonal';
import { BasicMIDI } from 'spessasynth_core';
import {
  parseNoteSequence,
  type NoteSequence,
  type PracticeHand,
  type SequenceNote,
  type SequencePedalEvent,
} from './schemas/noteSequence.schema';

export const MAX_MIDI_FILE_BYTES = 10 * 1024 * 1024;

const PERCUSSION_CHANNEL = 9;
const SUSTAIN_CC_NUMBER = 64;
const SUSTAIN_ACTIVE_THRESHOLD = 64;
const DEFAULT_HAND_SPLIT_MIDI = 60;
const DEFAULT_CHORD_BPM = 100;
const DEFAULT_BEATS_PER_CHORD = 4;
const DEFAULT_CHORD_OCTAVE = 4;
const DEFAULT_CHORD_VELOCITY = 96;

export interface MidiToNoteSequenceOptions {
  readonly id?: string;
  readonly title?: string;
  readonly fileName?: string;
  readonly handSplitMidi?: number;
}

export interface ChordProgressionSectionInput {
  readonly type?: string;
  readonly label?: string;
  readonly chords: readonly string[];
}

export interface ChordProgressionSource {
  readonly id?: string;
  readonly title: string;
  readonly artist?: string;
  readonly chords?: readonly string[];
  readonly sections?: readonly ChordProgressionSectionInput[];
}

export interface ChordProgressionToNoteSequenceOptions {
  readonly id?: string;
  readonly bpm?: number;
  readonly beatsPerChord?: number;
  readonly baseOctave?: number;
  readonly velocity?: number;
  readonly handSplitMidi?: number;
}

interface UnidentifiedSequenceNote {
  readonly midi: number;
  readonly startSec: number;
  readonly durationSec: number;
  readonly velocity: number;
  readonly hand: PracticeHand;
  readonly channel: number;
}

function assertHandSplitMidi(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 127) {
    throw new RangeError(
      `Neplatné MIDI rozhraní pro rozdělení rukou: ${String(value)} (povoleno 0..127)`,
    );
  }
  return value;
}

function assignHand(midi: number, handSplitMidi: number): PracticeHand {
  return midi < handSplitMidi ? 'left' : 'right';
}

function sanitizeIdPart(value: string): string {
  const sanitized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return sanitized.length > 0 ? sanitized : 'sequence';
}

function stripFileExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  return lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
}

function resolveMidiTitle(
  parsed: BasicMIDI,
  options: MidiToNoteSequenceOptions,
): string {
  const candidates: readonly (string | undefined)[] = [
    options.title,
    parsed.getName(),
    options.fileName ? stripFileExtension(options.fileName) : undefined,
    parsed.fileName ? stripFileExtension(parsed.fileName) : undefined,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return 'Bez názvu';
}

function resolveInitialBpm(parsed: BasicMIDI): number {
  const tempoAtStart = parsed.tempoChanges.find((change) => change.ticks === 0);
  if (!tempoAtStart) {
    throw new Error('MIDI soubor neobsahuje výchozí tempo na ticku 0');
  }
  return Math.round(tempoAtStart.tempo * 100) / 100;
}

function buildUnidentifiedNotes(
  parsed: BasicMIDI,
  handSplitMidi: number,
): readonly UnidentifiedSequenceNote[] {
  const channelNotes = parsed.getNoteTimes();
  const notes: UnidentifiedSequenceNote[] = [];

  for (let channel = 0; channel < channelNotes.length; channel += 1) {
    if (channel === PERCUSSION_CHANNEL) {
      continue;
    }
    const notesInChannel = channelNotes[channel];
    if (!notesInChannel) {
      continue;
    }
    for (const noteTime of notesInChannel) {
      notes.push({
        midi: noteTime.midiNote,
        startSec: noteTime.start,
        durationSec: noteTime.length,
        velocity: noteTime.velocity,
        hand: assignHand(noteTime.midiNote, handSplitMidi),
        channel,
      });
    }
  }

  if (notes.length === 0) {
    throw new Error('MIDI soubor neobsahuje žádné použitelné noty');
  }

  return [...notes].sort((left, right) => {
    if (left.startSec !== right.startSec) {
      return left.startSec - right.startSec;
    }
    if (left.midi !== right.midi) {
      return left.midi - right.midi;
    }
    return left.channel - right.channel;
  });
}

function buildSustainPedalEvents(
  parsed: BasicMIDI,
  durationSec: number,
): SequencePedalEvent[] {
  const rawEvents: Array<{ timeSec: number; value: number }> = [];

  for (const track of parsed.tracks) {
    for (const message of track.events) {
      const command = message.statusByte & 0xf0;
      const channel = message.statusByte & 0x0f;
      if (command !== 0xb0 || channel === PERCUSSION_CHANNEL) {
        continue;
      }
      if (message.data.length < 2) {
        continue;
      }
      const controller = message.data[0];
      const value = message.data[1];
      if (controller !== SUSTAIN_CC_NUMBER || value === undefined) {
        continue;
      }
      const timeSec = Math.max(0, Math.min(durationSec, parsed.midiTicksToSeconds(message.ticks)));
      rawEvents.push({
        timeSec,
        value: value & 0x7f,
      });
    }
  }

  rawEvents.sort((left, right) => left.timeSec - right.timeSec);

  const normalized: SequencePedalEvent[] = [];
  let lastValue = 0;
  for (const event of rawEvents) {
    if (normalized.length > 0 && event.value === lastValue) {
      continue;
    }
    normalized.push({
      timeSec: event.timeSec,
      pedal: 'sustain',
      value: event.value,
    });
    lastValue = event.value;
  }

  if (lastValue >= SUSTAIN_ACTIVE_THRESHOLD) {
    normalized.push({
      timeSec: durationSec,
      pedal: 'sustain',
      value: 0,
    });
  }

  return normalized;
}

export function parseMidiToNoteSequence(
  arrayBuffer: ArrayBuffer,
  options: MidiToNoteSequenceOptions = {},
): NoteSequence {
  if (!(arrayBuffer instanceof ArrayBuffer)) {
    throw new TypeError('MIDI vstup musí být ArrayBuffer');
  }
  if (arrayBuffer.byteLength === 0) {
    throw new Error('MIDI soubor je prázdný');
  }
  if (arrayBuffer.byteLength > MAX_MIDI_FILE_BYTES) {
    throw new Error(
      `MIDI soubor překračuje limit 10 MB (${String(arrayBuffer.byteLength)} B)`,
    );
  }

  const handSplitMidi = assertHandSplitMidi(options.handSplitMidi ?? DEFAULT_HAND_SPLIT_MIDI);

  let parsed: BasicMIDI;
  try {
    parsed = BasicMIDI.fromArrayBuffer(arrayBuffer, options.fileName);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Nepodařilo se načíst MIDI soubor: ${message}`);
  }

  const unidentifiedNotes = buildUnidentifiedNotes(parsed, handSplitMidi);
  const notes: SequenceNote[] = unidentifiedNotes.map((note, index) => ({
    id: `midi-note-${String(index)}`,
    ...note,
  }));
  const title = resolveMidiTitle(parsed, options);
  const id = options.id ?? `midi-${sanitizeIdPart(title)}`;
  const lastNoteEnd = notes.reduce(
    (latestEnd, note) => Math.max(latestEnd, note.startSec + note.durationSec),
    0,
  );
  const durationSec = Math.max(parsed.duration, lastNoteEnd);
  const pedalEvents = buildSustainPedalEvents(parsed, durationSec);

  return parseNoteSequence({
    schemaVersion: 1,
    id,
    title,
    source: 'midi-file',
    bpm: resolveInitialBpm(parsed),
    durationSec,
    minMidi: notes.reduce((minimum, note) => Math.min(minimum, note.midi), 127),
    maxMidi: notes.reduce((maximum, note) => Math.max(maximum, note.midi), 0),
    notes,
    pedalEvents,
  });
}

function normalizeChordSymbol(chordName: string): string {
  const trimmed = chordName.trim();
  const minorSuffix = /^([A-G][#b]?)mi(.*)$/.exec(trimmed);
  return minorSuffix ? `${minorSuffix[1]}m${minorSuffix[2]}` : trimmed;
}

function chordToVoicedMidi(chordName: string, baseOctave: number): readonly number[] {
  const normalized = normalizeChordSymbol(chordName);
  const chord = Chord.get(normalized);
  if (chord.empty || chord.notes.length === 0) {
    throw new Error(`Neplatný název akordu: ${chordName}`);
  }
  const rootPitchClass = chord.notes[0];
  const root = Note.get(`${rootPitchClass}${String(baseOctave)}`);
  if (root.midi === null) {
    throw new Error(`Nelze určit MIDI notu pro akord: ${chordName}`);
  }

  const midiNotes: number[] = [root.midi];
  let previousMidi = root.midi;
  for (const pitchClass of chord.notes.slice(1)) {
    const note = Note.get(`${pitchClass}${String(baseOctave)}`);
    if (note.midi === null) {
      throw new Error(`Nelze určit MIDI notu ${pitchClass} pro akord: ${chordName}`);
    }
    let candidate = note.midi;
    while (candidate <= previousMidi) {
      candidate += 12;
    }
    midiNotes.push(candidate);
    previousMidi = candidate;
  }
  return midiNotes;
}

function extractProgressionChords(source: ChordProgressionSource): readonly string[] {
  if (Array.isArray(source.sections) && source.sections.length > 0) {
    const sectionChords: string[] = [];
    for (const section of source.sections) {
      if (!Array.isArray(section.chords)) {
        throw new Error('Sekce akordové progrese musí obsahovat pole chords');
      }
      sectionChords.push(...section.chords);
    }
    return sectionChords;
  }
  if (!Array.isArray(source.chords)) {
    throw new Error('Akordová progrese musí obsahovat pole chords nebo sections');
  }
  return [...source.chords];
}

function assertBpm(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 300) {
    throw new RangeError(`Neplatné BPM: ${String(bpm)} (povoleno 20..300)`);
  }
  return bpm;
}

function assertBeatsPerChord(beats: number): number {
  if (!Number.isFinite(beats) || beats <= 0) {
    throw new RangeError(`Neplatný počet dob na akord: ${String(beats)}`);
  }
  return beats;
}

function assertBaseOctave(octave: number): number {
  if (!Number.isInteger(octave) || octave < 0 || octave > 7) {
    throw new RangeError(`Neplatná základní oktáva akordů: ${String(octave)} (povoleno 0..7)`);
  }
  return octave;
}

function assertVelocity(velocity: number): number {
  if (!Number.isInteger(velocity) || velocity < 1 || velocity > 127) {
    throw new RangeError(`Neplatná velocity: ${String(velocity)} (povoleno 1..127)`);
  }
  return velocity;
}

export function convertChordProgressionToNoteSequence(
  source: ChordProgressionSource,
  options: ChordProgressionToNoteSequenceOptions = {},
): NoteSequence {
  const title = typeof source.title === 'string' ? source.title.trim() : '';
  if (title.length === 0) {
    throw new Error('Akordová progrese musí mít neprázdný název');
  }
  const chords = extractProgressionChords(source);
  if (chords.length === 0) {
    throw new Error(`Akordová progrese "${title}" neobsahuje žádné akordy`);
  }

  const bpm = assertBpm(options.bpm ?? DEFAULT_CHORD_BPM);
  const beatsPerChord = assertBeatsPerChord(options.beatsPerChord ?? DEFAULT_BEATS_PER_CHORD);
  const baseOctave = assertBaseOctave(options.baseOctave ?? DEFAULT_CHORD_OCTAVE);
  const velocity = assertVelocity(options.velocity ?? DEFAULT_CHORD_VELOCITY);
  const handSplitMidi = assertHandSplitMidi(options.handSplitMidi ?? DEFAULT_HAND_SPLIT_MIDI);
  const chordDurationSec = (beatsPerChord * 60) / bpm;

  const notes: SequenceNote[] = [];
  chords.forEach((rawChord, chordIndex) => {
    if (typeof rawChord !== 'string' || rawChord.trim().length === 0) {
      throw new Error(`Akord na indexu ${String(chordIndex)} musí být neprázdný řetězec`);
    }
    const midiNotes = chordToVoicedMidi(rawChord, baseOctave);
    const startSec = chordIndex * chordDurationSec;
    midiNotes.forEach((midi, noteIndex) => {
      if (midi < 0 || midi > 127) {
        throw new RangeError(
          `Akord "${rawChord}" vytvořil MIDI notu mimo rozsah 0..127: ${String(midi)}`,
        );
      }
      notes.push({
        id: `chord-${String(chordIndex)}-${String(noteIndex)}`,
        midi,
        startSec,
        durationSec: chordDurationSec,
        velocity,
        hand: assignHand(midi, handSplitMidi),
        channel: 0,
      });
    });
  });

  const resolvedId =
    options.id ??
    (typeof source.id === 'string' && source.id.trim().length > 0
      ? source.id.trim()
      : `chords-${sanitizeIdPart(title)}`);

  return parseNoteSequence({
    schemaVersion: 1,
    id: resolvedId,
    title,
    source: 'chord-progression',
    bpm,
    durationSec: chords.length * chordDurationSec,
    minMidi: notes.reduce((minimum, note) => Math.min(minimum, note.midi), 127),
    maxMidi: notes.reduce((maximum, note) => Math.max(maximum, note.midi), 0),
    notes,
  });
}
