import { describe, expect, it } from 'vitest'
import {
  MIDI_NOTE_NAMES,
  getKeyPositionInOctave,
  getWhiteKeyIndex,
  isBlackKey,
  midiToNoteName,
} from './notes'

describe('notes utils', () => {
  it('defines 12 chromatic note names', () => {
    expect(MIDI_NOTE_NAMES).toHaveLength(12)
    expect(MIDI_NOTE_NAMES[0]).toBe('C')
    expect(MIDI_NOTE_NAMES[11]).toBe('B')
  })

  it('converts MIDI numbers to scientific pitch notation', () => {
    expect(midiToNoteName(21)).toBe('A0')
    expect(midiToNoteName(60)).toBe('C4')
    expect(midiToNoteName(69)).toBe('A4')
    expect(midiToNoteName(108)).toBe('C8')
    expect(midiToNoteName(61)).toBe('C#4')
  })

  it('identifies black and white keys accurately', () => {
    expect(isBlackKey(60)).toBe(false) // C4
    expect(isBlackKey(61)).toBe(true) // C#4
    expect(isBlackKey(62)).toBe(false) // D4
    expect(isBlackKey(63)).toBe(true) // D#4
    expect(isBlackKey(64)).toBe(false) // E4
    expect(isBlackKey(65)).toBe(false) // F4
    expect(isBlackKey(66)).toBe(true) // F#4
    expect(isBlackKey(68)).toBe(true) // G#4
    expect(isBlackKey(70)).toBe(true) // A#4
    expect(isBlackKey(71)).toBe(false) // B4
  })

  it('returns key position in octave (0-11)', () => {
    expect(getKeyPositionInOctave(60)).toBe(0)
    expect(getKeyPositionInOctave(64)).toBe(4)
    expect(getKeyPositionInOctave(71)).toBe(11)
  })

  it('maps white keys to indices 0-6 and black keys to -1', () => {
    expect(getWhiteKeyIndex(60)).toBe(0) // C
    expect(getWhiteKeyIndex(62)).toBe(1) // D
    expect(getWhiteKeyIndex(64)).toBe(2) // E
    expect(getWhiteKeyIndex(65)).toBe(3) // F
    expect(getWhiteKeyIndex(67)).toBe(4) // G
    expect(getWhiteKeyIndex(69)).toBe(5) // A
    expect(getWhiteKeyIndex(71)).toBe(6) // B
    expect(getWhiteKeyIndex(61)).toBe(-1) // C#
  })
})
