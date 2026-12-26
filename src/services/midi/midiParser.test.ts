import { describe, expect, it } from 'vitest';
import { parseMidiMessage } from './midiParser';

describe('midiParser', () => {
  it('parses noteOn and noteOff including velocity 0 noteOn', () => {
    expect(parseMidiMessage(new Uint8Array([0x92, 60, 100]), 12.5)).toEqual({
      type: 'noteOn',
      channel: 2,
      note: 60,
      velocity: 100,
      timestampMs: 12.5,
    });

    expect(parseMidiMessage(new Uint8Array([0x90, 64, 0]), 13)).toEqual({
      type: 'noteOff',
      channel: 0,
      note: 64,
      timestampMs: 13,
    });

    expect(parseMidiMessage(new Uint8Array([0x8f, 72, 64]), 14)).toEqual({
      type: 'noteOff',
      channel: 15,
      note: 72,
      timestampMs: 14,
    });
  });

  it('parses sustain, sostenuto and soft pedals with half-pedaling', () => {
    expect(parseMidiMessage(new Uint8Array([0xb0, 64, 127]), 1)).toEqual({
      type: 'pedal',
      channel: 0,
      pedal: 'sustain',
      value: 127,
      active: true,
      timestampMs: 1,
    });
    expect(parseMidiMessage(new Uint8Array([0xb1, 66, 63]), 2)).toEqual({
      type: 'pedal',
      channel: 1,
      pedal: 'sostenuto',
      value: 63,
      active: false,
      timestampMs: 2,
    });
    expect(parseMidiMessage(new Uint8Array([0xb2, 67, 64]), 3)).toEqual({
      type: 'pedal',
      channel: 2,
      pedal: 'soft',
      value: 64,
      active: true,
      timestampMs: 3,
    });
  });

  it('parses generic control change messages', () => {
    expect(parseMidiMessage(new Uint8Array([0xb0, 7, 100]), 5)).toEqual({
      type: 'controlChange',
      channel: 0,
      controller: 7,
      value: 100,
      timestampMs: 5,
    });
  });

  it('parses 14-bit pitch bend values', () => {
    expect(parseMidiMessage(new Uint8Array([0xe0, 0x00, 0x00]), 1)).toEqual({
      type: 'pitchBend',
      channel: 0,
      value: -8192,
      timestampMs: 1,
    });
    expect(parseMidiMessage(new Uint8Array([0xe3, 0x00, 0x40]), 2)).toEqual({
      type: 'pitchBend',
      channel: 3,
      value: 0,
      timestampMs: 2,
    });
    expect(parseMidiMessage(new Uint8Array([0xe0, 0x7f, 0x7f]), 3)).toEqual({
      type: 'pitchBend',
      channel: 0,
      value: 8191,
      timestampMs: 3,
    });
  });

  it('returns null for unsupported channel and system messages', () => {
    expect(parseMidiMessage(new Uint8Array([0xa0, 60, 100]), 1)).toBeNull();
    expect(parseMidiMessage(new Uint8Array([0xd0, 100]), 1)).toBeNull();
    expect(parseMidiMessage(new Uint8Array([0xf8]), 1)).toBeNull();
  });

  it('fails fast on malformed messages', () => {
    expect(() => parseMidiMessage(new Uint8Array([]), 1)).toThrow(/prázdná/);
    expect(() => parseMidiMessage(new Uint8Array([0x3c, 0, 0]), 1)).toThrow(/status/);
    expect(() => parseMidiMessage(new Uint8Array([0x90, 60]), 1)).toThrow(/krátká/);
    expect(() => parseMidiMessage(new Uint8Array([0x90, 200, 100]), 1)).toThrow(/0\.\.127/);
    expect(() => parseMidiMessage(new Uint8Array([0x90, 60, 100]), -1)).toThrow(/timestamp/);
  });
});
