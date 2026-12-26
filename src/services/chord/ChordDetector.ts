import { Chord, Note } from '@tonaljs/tonal';
import { useNotationStore } from '../../stores/useNotationStore';

const DEFAULT_OCTAVE = 4; // C4 jako základní oktáva
const MIN_MIDI = 21; // A0
const MAX_MIDI = 108; // C8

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
