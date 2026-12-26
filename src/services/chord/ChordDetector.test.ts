import { describe, expect, it } from 'vitest'
import { ChordDetector, chordToMidiNotes } from './ChordDetector'

describe('ChordDetector', () => {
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
