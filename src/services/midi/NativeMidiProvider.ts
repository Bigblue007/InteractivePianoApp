import type { NativeAudioAPI } from '../../preload/types';
import { logger } from '../../utils/logger';
import type {
  NativeMidiDeviceInfo,
  NativeRealtimeEvent,
} from '../audio/schemas/nativeAudio.schema';
import type {
  MidiDeviceInfo,
  MidiDevicesChangeHandler,
  MidiEvent,
  MidiEventHandler,
  MidiProvider,
} from './ports/MidiProvider';

export type NativeMidiEventMetaHandler = (
  event: MidiEvent,
  alreadyRoutedToAudio: boolean,
) => void;

export interface NativeMidiProviderOptions {
  api?: NativeAudioAPI;
}

function getDefaultNativeApi(): NativeAudioAPI | null {
  if (typeof window === 'undefined' || !window.electronAPI?.audioNative) {
    return null;
  }
  return window.electronAPI.audioNative;
}

function mapDevice(device: NativeMidiDeviceInfo): MidiDeviceInfo {
  return {
    id: device.id,
    name: device.name,
    manufacturer: device.manufacturer,
    state: device.state,
    backend: 'native-midir',
  };
}

export class NativeMidiProvider implements MidiProvider {
  readonly backendId = 'native-midir' as const;

  private readonly api: NativeAudioAPI | null;
  private inputs: MidiDeviceInfo[] = [];
  private selectedInputId: string | null = null;
  private readonly eventListeners = new Set<MidiEventHandler>();
  private readonly metaEventListeners = new Set<NativeMidiEventMetaHandler>();
  private readonly deviceListeners = new Set<MidiDevicesChangeHandler>();
  private unsubscribeRealtime: (() => void) | null = null;
  private disposed = false;

  constructor(options: NativeMidiProviderOptions = {}) {
    this.api = options.api ?? getDefaultNativeApi();
  }

  isSupported(): boolean {
    return this.api !== null;
  }

  async initialize(): Promise<void> {
    if (this.disposed) {
      throw new Error('NativeMidiProvider is disposed');
    }
    if (!this.api) {
      throw new Error('Native MIDI API is unavailable');
    }

    await this.api.connectRealtimePort();
    this.attachListener();

    const rawDevices = await this.api.listMidiInputs();
    this.inputs = rawDevices.map(mapDevice);
    this.emitDevices();
  }

  getInputs(): MidiDeviceInfo[] {
    return this.inputs.map((device) => ({ ...device }));
  }

  selectInput(deviceId: string | null): void {
    if (!this.api || this.disposed) {
      return;
    }
    this.selectedInputId = deviceId;
    this.api.sendRealtimeCommand({
      type: 'midiSelectInput',
      deviceId,
    });
  }

  getSelectedInputId(): string | null {
    return this.selectedInputId;
  }

  onEvent(handler: MidiEventHandler): () => void {
    this.eventListeners.add(handler);
    return () => {
      this.eventListeners.delete(handler);
    };
  }

  onEventWithMeta(handler: NativeMidiEventMetaHandler): () => void {
    this.metaEventListeners.add(handler);
    return () => {
      this.metaEventListeners.delete(handler);
    };
  }

  onDevicesChange(handler: MidiDevicesChangeHandler): () => void {
    this.deviceListeners.add(handler);
    return () => {
      this.deviceListeners.delete(handler);
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.api) {
      try {
        this.api.sendRealtimeCommand({ type: 'midiSelectInput', deviceId: null });
      } catch (error) {
        logger.debug('NativeMidiProvider', 'Failed to detach MIDI input on dispose', error);
      }
    }
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
    this.eventListeners.clear();
    this.metaEventListeners.clear();
    this.deviceListeners.clear();
    this.inputs = [];
    this.selectedInputId = null;
  }

  private attachListener(): void {
    if (!this.api || this.unsubscribeRealtime) {
      return;
    }
    this.unsubscribeRealtime = this.api.onRealtimeEvent((msg: NativeRealtimeEvent) => {
      if (this.disposed) {
        return;
      }
      if (msg.type === 'midiDevices') {
        this.inputs = msg.devices.map(mapDevice);
        this.emitDevices();
      } else if (msg.type === 'midiEvent') {
        // Align native midir port-relative timestamps to the renderer performance.now() clock
        // so Free Play rising notes and visual timing stay synchronized with PixiJS frames.
        const midiEvent: MidiEvent = {
          ...msg.event,
          timestampMs: performance.now(),
        };
        for (const listener of this.eventListeners) {
          listener(midiEvent);
        }
        for (const metaListener of this.metaEventListeners) {
          metaListener(midiEvent, msg.alreadyRoutedToAudio);
        }
      }
    });
  }

  private emitDevices(): void {
    const snapshot = this.getInputs();
    for (const listener of this.deviceListeners) {
      listener(snapshot);
    }
  }
}
