import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useNotationStore } from '../../stores/useNotationStore'
import {
  ChordDetector,
  buildRootPositionMidiChord,
  chordToMidiNotes,
  formatInvertedChordName,
  invertMidiChord,
  selectVoiceLedInversion,
} from './ChordDetector'

describe('ChordDetector', () => {
  beforeEach(() => {
    useNotationStore.getState().setStandard('jazz')
    useNotationStore.getState().setAccidentalPreference('auto')
  })

  afterEach(() => {
    useNotationStore.getState().setStandard('jazz')
    useNotationStore.getState().setAccidentalPreference('auto')
  })

  it('returns null for empty note sets', () => {
    expect(ChordDetector.detectChord(new Set())).toBeNull()
  })

  it('detects major, minor, and dominant seventh chords', () => {
    expect(ChordDetector.detectChord(new Set([60, 64, 67]))).toBe('C')
    expect(ChordDetector.detectChord(new Set([57, 60, 64]))).toBe('Am')
    expect(ChordDetector.detectChord(new Set([55, 59, 62, 65]))).toBe('G7')
  })

  it('detects inversions as slash chords when bass differs from root', () => {
    // C major first inversion (E in bass)
    expect(ChordDetector.detectChord(new Set([52, 60, 67]))).toBe('C/E')
  })

  it('spells enharmonic chords consistently according to accidentalPreference', () => {
    // C#dim / Dbdim: C#4 (61), E4 (64), G4 (67)
    const cSharpDim = new Set([61, 64, 67])
    // Bb7 / A#7: Bb4 (70), D5 (74), F5 (77), Ab5 (80)
    const bFlat7 = new Set([70, 74, 77, 80])

    useNotationStore.getState().setAccidentalPreference('auto')
    expect(ChordDetector.detectChord(cSharpDim)).toBe('C#dim')
    expect(ChordDetector.detectChord(bFlat7)).toBe('Bb7')

    useNotationStore.getState().setAccidentalPreference('sharp')
    expect(ChordDetector.detectChord(cSharpDim)).toBe('C#dim')
    expect(ChordDetector.detectChord(bFlat7)).toBe('A#7')

    useNotationStore.getState().setAccidentalPreference('flat')
    expect(ChordDetector.detectChord(cSharpDim)).toBe('Dbdim')
    expect(ChordDetector.detectChord(bFlat7)).toBe('Bb7')
  })

  it('calculates ascending semitone intervals', () => {
    expect(ChordDetector.getIntervals(new Set([60, 64, 67]))).toEqual([4, 3])
    expect(ChordDetector.getIntervals(new Set([67, 60, 64]))).toEqual([4, 3])
    expect(ChordDetector.getIntervals(new Set([60]))).toEqual([])
  })

  it('converts chord names to MIDI notes inside piano range', () => {
    expect(chordToMidiNotes('C', 4)).toEqual([60, 64, 67])
    expect(chordToMidiNotes('Am', 4)).toEqual([60, 64, 69])
    expect(chordToMidiNotes('Fmaj7', 4)).toEqual([60, 64, 65, 69])
    expect(chordToMidiNotes('NOT_A_CHORD', 4)).toEqual([])
    expect(ChordDetector.chordToMidiNotes('C', 4)).toEqual(chordToMidiNotes('C', 4))
  })
})

describe('buildRootPositionMidiChord', () => {
  it('builds ascending close-position root voicings', () => {
    expect(buildRootPositionMidiChord('C', 4)).toEqual([60, 64, 67])
    expect(buildRootPositionMidiChord('Am', 4)).toEqual([69, 72, 76])
    expect(buildRootPositionMidiChord('Cmaj7', 4)).toEqual([60, 64, 67, 71])
  })

  it('returns empty array for invalid chords and clamps to piano range 21..108', () => {
    expect(buildRootPositionMidiChord('NOT_A_CHORD', 4)).toEqual([])
    const highChord = buildRootPositionMidiChord('C', 8)
    expect(highChord.length).toBe(3)
    expect(highChord.every((n) => n >= 21 && n <= 108)).toBe(true)
    const lowChord = buildRootPositionMidiChord('C', 0)
    expect(lowChord.length).toBe(3)
    expect(lowChord.every((n) => n >= 21 && n <= 108)).toBe(true)
  })
})

describe('invertMidiChord', () => {
  it('does not mutate input array and computes triad inversions', () => {
    const input = [60, 64, 67] as const
    expect(invertMidiChord(input, 0)).toEqual([60, 64, 67])
    expect(invertMidiChord(input, 1)).toEqual([64, 67, 72])
    expect(invertMidiChord(input, 2)).toEqual([67, 72, 76])
    expect(input).toEqual([60, 64, 67])
    expect(ChordDetector.invertMidiChord(input, 1)).toEqual([64, 67, 72])
  })

  it('supports third inversion for seventh chords', () => {
    expect(invertMidiChord([60, 64, 67, 71], 3)).toEqual([71, 72, 76, 79])
  })

  it('shifts down an octave to stay within MIDI 21..108 near upper bound', () => {
    const inverted = invertMidiChord([96, 100, 103], 2)
    expect(inverted).toEqual([91, 96, 100])
    expect(inverted.every((n) => n >= 21 && n <= 108)).toBe(true)
  })

  it('handles edge cases cleanly', () => {
    expect(invertMidiChord([], 1)).toEqual([])
    expect(invertMidiChord([60], 2)).toEqual([60])
    expect(invertMidiChord([60, 64, 67], -1)).toEqual([60, 64, 67])
    // Clamps inversion to length - 1
    expect(invertMidiChord([60, 64, 67], 5)).toEqual([67, 72, 76])
  })
})

describe('formatInvertedChordName', () => {
  it('formats slash notation for inversions', () => {
    expect(formatInvertedChordName('C', [60, 64, 67], 0)).toBe('C')
    expect(formatInvertedChordName('C', [64, 67, 72], 1)).toBe('C/E')
    expect(formatInvertedChordName('C', [67, 72, 76], 2)).toBe('C/G')
    expect(formatInvertedChordName('Cmaj7', [71, 72, 76, 79], 3)).toBe('Cmaj7/B')
    expect(ChordDetector.formatInvertedChordName('C', [64, 67, 72], 1)).toBe('C/E')
  })

  it('strips duplicate slash and returns base name when bass matches root', () => {
    expect(formatInvertedChordName('C/E', [60, 64, 67], 0)).toBe('C')
    expect(formatInvertedChordName('C', [60, 64, 67], 1)).toBe('C')
  })
})

describe('selectVoiceLedInversion', () => {
  it('returns root position when previous chord is empty', () => {
    expect(selectVoiceLedInversion([65, 69, 72], [])).toEqual({
      inversion: 0,
      midiNotes: [65, 69, 72],
      distance: 0,
    })
  })

  it('chooses minimal voice movement from C to F (2nd inversion F/C)', () => {
    const result = selectVoiceLedInversion([65, 69, 72], [60, 64, 67])
    expect(result.inversion).toBe(2)
    expect(result.midiNotes).toEqual([60, 65, 69])
    expect(formatInvertedChordName('F', result.midiNotes, result.inversion)).toBe('F/C')
  })

  it('chooses minimal voice movement from C to G (1st inversion G/B)', () => {
    const result = ChordDetector.selectVoiceLedInversion([67, 71, 74], [60, 64, 67])
    expect(result.inversion).toBe(1)
    expect(result.midiNotes).toEqual([59, 62, 67])
    expect(formatInvertedChordName('G', result.midiNotes, result.inversion)).toBe('G/B')
  })
})
