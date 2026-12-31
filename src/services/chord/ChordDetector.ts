import { Chord, Note } from '@tonaljs/tonal';
import { useNotationStore } from '../../stores/useNotationStore';

const DEFAULT_OCTAVE = 4; // C4 jako základní oktáva
const MIN_MIDI = 21; // A0
const MAX_MIDI = 108; // C8

export interface VoiceLeadingResult {
  inversion: number;
  midiNotes: number[];
  distance: number;
}

function normalizeMidiNotes(midiNotes: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const midi of midiNotes) {
    if (Number.isFinite(midi)) {
      const rounded = Math.round(midi);
      if (rounded >= MIN_MIDI && rounded <= MAX_MIDI) {
        unique.add(rounded);
      }
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function extractRootPitchClass(chordName: string): string | null {
  try {
    const chordInfo = Chord.get(chordName);
    if (chordInfo.tonic) {
      return Note.pitchClass(chordInfo.tonic);
    }
  } catch {
    // Fallback na regulární výraz níže
  }
  const match = chordName.match(/^([A-G][#b]?)/);
  if (match) {
    try {
      return Note.pitchClass(match[1]);
    } catch {
      return null;
    }
  }
  return null;
}

function computeVoiceLeadingDistance(
  candidate: readonly number[],
  previous: readonly number[],
): number {
  let noteDistanceSum = 0;
  for (const note of candidate) {
    let minDistance = Number.POSITIVE_INFINITY;
    for (const prevNote of previous) {
      const diff = Math.abs(note - prevNote);
      if (diff < minDistance) {
        minDistance = diff;
      }
    }
    noteDistanceSum += minDistance;
  }

  const candidateCentroid =
    candidate.reduce((sum, note) => sum + note, 0) / candidate.length;
  const previousCentroid =
    previous.reduce((sum, note) => sum + note, 0) / previous.length;

  return noteDistanceSum + Math.abs(candidateCentroid - previousCentroid);
}

/**
 * Sestaví akord v základním tvaru jako vzestupný close-position voicing
 * v rozsahu 88-klávesové klaviatury (MIDI 21..108).
 */
export function buildRootPositionMidiChord(
  chordName: string,
  octave: number = DEFAULT_OCTAVE,
): number[] {
  try {
    const chord = Chord.get(chordName);
    if (!chord.notes || chord.notes.length === 0) {
      return [];
    }

    const pitchClasses = chord.notes;
    const midiNotes: number[] = [];

    for (let i = 0; i < pitchClasses.length; i++) {
      const pitchClass = pitchClasses[i];
      const baseNote = Note.get(`${pitchClass}${octave}`);
      if (baseNote.midi === null) {
        continue;
      }

      if (i === 0) {
        midiNotes.push(baseNote.midi);
      } else {
        const prevMidi = midiNotes[midiNotes.length - 1];
        let midi = baseNote.midi;
        while (midi <= prevMidi) {
          midi += 12;
        }
        midiNotes.push(midi);
      }
    }

    if (midiNotes.length === 0) {
      return [];
    }

    let shifted = [...midiNotes];
    while (shifted[shifted.length - 1] > MAX_MIDI && shifted[0] - 12 >= MIN_MIDI) {
      shifted = shifted.map((note) => note - 12);
    }
    while (shifted[0] < MIN_MIDI && shifted[shifted.length - 1] + 12 <= MAX_MIDI) {
      shifted = shifted.map((note) => note + 12);
    }

    return normalizeMidiNotes(shifted);
  } catch {
    return [];
  }
}

/**
 * Vytvoří obrat akordu bez mutace vstupního pole.
 * Přesouvá nejnižší tón(y) o +12 půltónů (nebo násobky +12 nad nejvyšší tón)
 * a při překročení MAX_MIDI (108) posune celý akord o oktávu níž, aby zůstal v rozsahu 21..108.
 */
export function invertMidiChord(
  midiNotes: readonly number[],
  inversion: number,
): number[] {
  const sorted = normalizeMidiNotes(midiNotes);
  if (sorted.length <= 1 || !Number.isFinite(inversion) || inversion <= 0) {
    return sorted;
  }

  const steps = Math.min(Math.floor(inversion), sorted.length - 1);
  const result = [...sorted];

  for (let step = 0; step < steps; step++) {
    const lowest = result.shift();
    if (lowest === undefined) {
      break;
    }
    const highest = result[result.length - 1] ?? lowest;
    let raised = lowest + 12;
    while (raised <= highest) {
      raised += 12;
    }
    result.push(raised);
    result.sort((a, b) => a - b);
  }

  while (result[result.length - 1] > MAX_MIDI && result[0] - 12 >= MIN_MIDI) {
    for (let i = 0; i < result.length; i++) {
      result[i] -= 12;
    }
  }

  return normalizeMidiNotes(result);
}

/**
 * Formátuje slash notaci obratu akordu (např. "C" -> "C/E", "Cmaj7" -> "Cmaj7/B").
 */
export function formatInvertedChordName(
  baseChordName: string,
  invertedMidiNotes: readonly number[],
  inversion: number,
): string {
  const chordWithoutSlash = baseChordName.split('/')[0];
  if (!Number.isFinite(inversion) || inversion <= 0 || invertedMidiNotes.length === 0) {
    return chordWithoutSlash;
  }

  const bassMidi = Math.min(...invertedMidiNotes);
  let bassPc: string | null = null;
  try {
    bassPc = Note.pitchClass(Note.fromMidi(bassMidi));
  } catch {
    return chordWithoutSlash;
  }

  const rootPc = extractRootPitchClass(chordWithoutSlash);
  if (!rootPc || !bassPc) {
    return chordWithoutSlash;
  }

  const rootChroma = Note.chroma(rootPc);
  const bassChroma = Note.chroma(bassPc);
  if (rootChroma !== undefined && bassChroma !== undefined && rootChroma === bassChroma) {
    return chordWithoutSlash;
  }

  return `${chordWithoutSlash}/${bassPc}`;
}

/**
 * Vybere obrat (0..3) a oktávové posazení akordu s nejmenším pohybem hlasů
 * vůči předchozímu akordu (Voice Leading / Auto-Inversion).
 */
export function selectVoiceLedInversion(
  rootMidiNotes: readonly number[],
  previousMidiNotes: readonly number[],
): VoiceLeadingResult {
  const normalizedRoot = normalizeMidiNotes(rootMidiNotes);
  if (normalizedRoot.length === 0) {
    return { inversion: 0, midiNotes: [], distance: 0 };
  }

  const normalizedPrevious = normalizeMidiNotes(previousMidiNotes);
  if (normalizedPrevious.length === 0) {
    return {
      inversion: 0,
      midiNotes: invertMidiChord(normalizedRoot, 0),
      distance: 0,
    };
  }

  const maxInversion = Math.min(3, normalizedRoot.length - 1);
  let best: VoiceLeadingResult | null = null;

  for (let inversion = 0; inversion <= maxInversion; inversion++) {
    const baseVoicing = invertMidiChord(normalizedRoot, inversion);
    const octaveShifts = [0, -12, 12];

    for (const shift of octaveShifts) {
      const candidate = baseVoicing.map((note) => note + shift);
      if (candidate.some((note) => note < MIN_MIDI || note > MAX_MIDI)) {
        continue;
      }

      const distance = computeVoiceLeadingDistance(candidate, normalizedPrevious);
      if (
        best === null ||
        distance < best.distance - 1e-9 ||
        (Math.abs(distance - best.distance) <= 1e-9 && inversion < best.inversion)
      ) {
        best = {
          inversion,
          midiNotes: candidate,
          distance,
        };
      }
    }
  }

  return (
    best ?? {
      inversion: 0,
      midiNotes: invertMidiChord(normalizedRoot, 0),
      distance: 0,
    }
  );
}

/**
 * Konvertuje název akordu na pole MIDI not v rozsahu 88-klávesové klaviatury.
 *
 * @param chordName - Název akordu (např. "C", "Am", "Fmaj7")
 * @param octave - Základní oktáva (default 4 = C4)
 * @returns Pole MIDI not seřazené vzestupně bez duplicit
 */
export function chordToMidiNotes(
  chordName: string,
  octave: number = DEFAULT_OCTAVE
): number[] {
  try {
    const chord = Chord.get(chordName);
    if (!chord.notes || chord.notes.length === 0) {
      return [];
    }

    const pitchClasses = chord.notes;
    const midiNotes: number[] = [];
    const baseOctave = octave;

    for (let i = 0; i < pitchClasses.length; i++) {
      const pitchClass = pitchClasses[i];
      try {
        if (i === 0) {
          const note = Note.get(`${pitchClass}${baseOctave}`);
          if (note.midi !== null && note.midi >= MIN_MIDI && note.midi <= MAX_MIDI) {
            midiNotes.push(note.midi);
          }
        } else {
          let found = false;
          for (const offset of [0, 1, -1]) {
            const testOctave = baseOctave + offset;
            const note = Note.get(`${pitchClass}${testOctave}`);
            if (note.midi !== null) {
              const transposedMidi = note.midi;
              if (transposedMidi >= MIN_MIDI && transposedMidi <= MAX_MIDI) {
                midiNotes.push(transposedMidi);
                found = true;
                break;
              }
            }
          }
          if (!found) {
            for (const offset of [-2, -3]) {
              const testOctave = baseOctave + offset;
              try {
                const note = Note.get(`${pitchClass}${testOctave}`);
                if (note.midi !== null) {
                  const transposedMidi = note.midi;
                  if (transposedMidi >= MIN_MIDI && transposedMidi <= MAX_MIDI) {
                    midiNotes.push(transposedMidi);
                    break;
                  }
                }
              } catch {
                // Ignorovat neplatné oktávy
              }
            }
          }
        }
      } catch {
        // Ignorovat chyby při převodu jednotlivé noty
      }
    }

    return Array.from(new Set(midiNotes)).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export class ChordDetector {
  /**
   * Detekuje název akordu z aktivních MIDI not
   * @param activeNotes Set MIDI čísel (0-127)
   * @returns Název akordu nebo null
   */
  static detectChord(activeNotes: Set<number>): string | null {
    if (activeNotes.size === 0) {
      return null;
    }

    const pitchClasses = Array.from(activeNotes)
      .map((midi) => {
        try {
          const note = Note.fromMidi(midi);
          return Note.pitchClass(note);
        } catch {
          return null;
        }
      })
      .filter((pc): pc is string => pc !== null)
      .sort();

    if (pitchClasses.length === 0) {
      return null;
    }

    const candidates = Chord.detect(pitchClasses);
    if (candidates.length === 0) {
      return null;
    }

    const bassMidi = Math.min(...activeNotes);
    let bassPc: string | null = null;
    try {
      const bassNote = Note.fromMidi(bassMidi);
      bassPc = Note.pitchClass(bassNote);
    } catch {
      // Pokud konverze selže, použít první kandidát
    }

    let bestCandidate = candidates[0];
    let bestCandidateScore = 0;

    const getChordScore = (candidate: string): number => {
      const candidateName = candidate.split('/')[0];
      if (candidateName.match(/^[A-G][#b]?[Mm]$/)) {
        return 10;
      } else if (candidateName.match(/^[A-G][#b]?[Mm]?[#b]?5$/)) {
        return 5;
      } else if (candidateName.includes('#') || candidateName.includes('b')) {
        return 1;
      }
      return 3;
    };

    for (const candidate of candidates) {
      const score = getChordScore(candidate);
      if (score > bestCandidateScore) {
        bestCandidate = candidate;
        bestCandidateScore = score;
      }
    }

    const chordNameWithSlash = bestCandidate;
    const chordNameOnly = chordNameWithSlash.split('/')[0];
    let rootPc: string | null = null;

    try {
      const chordInfo = Chord.get(chordNameOnly);
      if (chordInfo.tonic) {
        rootPc = Note.pitchClass(chordInfo.tonic);
      } else {
        const match = chordNameOnly.match(/^([A-G][#b]?)/);
        if (match) {
          rootPc = Note.pitchClass(match[1]);
        }
      }
    } catch {
      const match = chordNameOnly.match(/^([A-G][#b]?)/);
      if (match) {
        try {
          rootPc = Note.pitchClass(match[1]);
        } catch {
          rootPc = null;
        }
      }
    }

    const normalizeChord = useNotationStore.getState().normalizeChordName;

    if (rootPc && bassPc && rootPc === bassPc && chordNameWithSlash.includes('/')) {
      return normalizeChord(chordNameOnly);
    }

    try {
      if (rootPc && bassPc && bassPc !== rootPc) {
        const slashChord = `${chordNameOnly}/${bassPc}`;
        return normalizeChord(slashChord);
      }
    } catch {
      // Pokud konverze selže, použít základní detekci
    }

    return normalizeChord(chordNameOnly);
  }

  /**
   * Konvertuje název akordu na pole MIDI not v rozsahu klaviatury
   */
  static chordToMidiNotes(chordName: string, octave: number = DEFAULT_OCTAVE): number[] {
    return chordToMidiNotes(chordName, octave);
  }

  /**
   * Vytvoří obrat akordu bez mutace vstupního pole
   */
  static invertMidiChord(midiNotes: readonly number[], inversion: number): number[] {
    return invertMidiChord(midiNotes, inversion);
  }

  /**
   * Formátuje slash notaci obratu akordu
   */
  static formatInvertedChordName(
    baseChordName: string,
    invertedMidiNotes: readonly number[],
    inversion: number,
  ): string {
    return formatInvertedChordName(baseChordName, invertedMidiNotes, inversion);
  }

  /**
   * Vybere obrat s nejhladším hlasovým vedením vůči předchozímu akordu
   */
  static selectVoiceLedInversion(
    rootMidiNotes: readonly number[],
    previousMidiNotes: readonly number[],
  ): VoiceLeadingResult {
    return selectVoiceLedInversion(rootMidiNotes, previousMidiNotes);
  }

  /**
   * Získá intervaly mezi notami
   */
  static getIntervals(activeNotes: Set<number>): number[] {
    const sorted = Array.from(activeNotes).sort((a, b) => a - b);
    const intervals: number[] = [];

    for (let i = 1; i < sorted.length; i++) {
      intervals.push(sorted[i] - sorted[i - 1]);
    }

    return intervals;
  }
}
