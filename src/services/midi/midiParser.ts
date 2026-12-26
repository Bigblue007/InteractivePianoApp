import {
  MidiVelocitySchema,
} from '../audio/schemas/soundPreset.schema';
import type { MidiEvent } from './ports/MidiProvider';
import type { PedalType } from '../audio/ports/AudioEngine';

const STATUS_MASK = 0xf0;
const CHANNEL_MASK = 0x0f;
const NOTE_OFF_STATUS = 0x80;
const NOTE_ON_STATUS = 0x90;
const CONTROL_CHANGE_STATUS = 0xb0;
const PITCH_BEND_STATUS = 0xe0;
const SUSTAIN_CONTROLLER = 64;
const SOSTENUTO_CONTROLLER = 66;
const SOFT_CONTROLLER = 67;
const PEDAL_THRESHOLD = 64;
const PITCH_BEND_CENTER = 8192;

function readDataByte(data: Uint8Array, index: number): number {
  const byte = data[index];
  if (byte === undefined) {
    throw new RangeError(`MIDI zpráva je příliš krátká (chybí byte na indexu ${String(index)})`);
  }
  if (byte > 0x7f) {
    throw new RangeError(
      `MIDI data byte musí být v rozsahu 0..127 (získáno: ${String(byte)})`,
    );
  }
  return MidiVelocitySchema.parse(byte);
}

function resolvePedal(controller: number): PedalType | null {
  switch (controller) {
    case SUSTAIN_CONTROLLER:
      return 'sustain';
    case SOSTENUTO_CONTROLLER:
      return 'sostenuto';
    case SOFT_CONTROLLER:
      return 'soft';
    default:
      return null;
  }
}

export function parseMidiMessage(data: Uint8Array, timestampMs: number): MidiEvent | null {
  if (!Number.isFinite(timestampMs) || timestampMs < 0) {
    throw new RangeError(
      `MIDI timestamp musí být nezáporné konečné číslo (získáno: ${String(timestampMs)})`,
    );
  }
  const status = data[0];
  if (status === undefined) {
    throw new RangeError('MIDI zpráva je prázdná');
  }
  if (status < 0x80) {
    throw new RangeError(
      `MIDI status byte musí mít nejvyšší bit nastavený (získáno: ${String(status)})`,
    );
  }
  if (status >= 0xf0) {
    return null;
  }

  const command = status & STATUS_MASK;
  const channel = status & CHANNEL_MASK;

  switch (command) {
    case NOTE_ON_STATUS: {
      const note = readDataByte(data, 1);
      const velocity = readDataByte(data, 2);
      if (velocity === 0) {
        return { type: 'noteOff', channel, note, timestampMs };
      }
      return { type: 'noteOn', channel, note, velocity, timestampMs };
    }
    case NOTE_OFF_STATUS: {
      const note = readDataByte(data, 1);
      readDataByte(data, 2);
      return { type: 'noteOff', channel, note, timestampMs };
    }
    case CONTROL_CHANGE_STATUS: {
      const controller = readDataByte(data, 1);
      const value = readDataByte(data, 2);
      const pedal = resolvePedal(controller);
      if (pedal) {
        return {
          type: 'pedal',
          channel,
          pedal,
          value,
          active: value >= PEDAL_THRESHOLD,
          timestampMs,
        };
      }
      return { type: 'controlChange', channel, controller, value, timestampMs };
    }
    case PITCH_BEND_STATUS: {
      const lsb = readDataByte(data, 1);
      const msb = readDataByte(data, 2);
      const value = ((msb << 7) | lsb) - PITCH_BEND_CENTER;
      return { type: 'pitchBend', channel, value, timestampMs };
    }
    default:
      return null;
  }
}
