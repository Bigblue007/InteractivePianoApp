import type { PedalType } from '../../audio/ports/AudioEngine';

export type MidiBackendId = 'webmidi' | 'native-midir';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string | null;
  state: 'connected' | 'disconnected';
  backend: MidiBackendId;
}

export type MidiEvent =
  | {
      type: 'noteOn';
      channel: number;
      note: number;
      velocity: number;
      timestampMs: number;
    }
  | {
      type: 'noteOff';
      channel: number;
      note: number;
      timestampMs: number;
    }
  | {
      type: 'pedal';
      channel: number;
      pedal: PedalType;
      value: number;
      active: boolean;
      timestampMs: number;
    }
  | {
      type: 'controlChange';
      channel: number;
      controller: number;
      value: number;
      timestampMs: number;
    }
  | {
      type: 'pitchBend';
      channel: number;
      value: number;
      timestampMs: number;
    };

export type MidiEventHandler = (event: MidiEvent) => void;
export type MidiDevicesChangeHandler = (devices: MidiDeviceInfo[]) => void;

export interface MidiProvider {
  readonly backendId: MidiBackendId;
  isSupported(): boolean;
  initialize(): Promise<void>;
  getInputs(): MidiDeviceInfo[];
  selectInput(deviceId: string | null): void;
  getSelectedInputId(): string | null;
  onEvent(handler: MidiEventHandler): () => void;
  onDevicesChange(handler: MidiDevicesChangeHandler): () => void;
  dispose(): void;
}
