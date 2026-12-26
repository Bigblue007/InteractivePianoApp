import type {
  MidiDevicesChangeHandler,
  MidiDeviceInfo,
  MidiEventHandler,
  MidiEvent,
  MidiProvider,
} from './ports/MidiProvider';
import { parseMidiMessage } from './midiParser';

export interface MidiInputPortLike {
  readonly id: string;
  readonly name: string | null;
  readonly manufacturer: string | null;
  readonly state: 'connected' | 'disconnected';
  onmidimessage: ((data: Uint8Array) => void) | null;
}

export interface MidiAccessLike {
  listInputs(): MidiInputPortLike[];
  getInput(id: string): MidiInputPortLike | null;
  setStateChangeHandler(handler: ((port: MidiInputPortLike | null) => void) | null): void;
}

export interface WebMidiEnvironment {
  requestAccess(): Promise<MidiAccessLike>;
}

function createBrowserMidiEnvironment(): WebMidiEnvironment {
  return {
    async requestAccess(): Promise<MidiAccessLike> {
      if (
        typeof navigator === 'undefined' ||
        typeof navigator.requestMIDIAccess !== 'function'
      ) {
        throw new Error('Web MIDI API není v tomto prostředí dostupné');
      }

      const access = await navigator.requestMIDIAccess({ sysex: false });
      const wrappers = new Map<string, MidiInputPortLike>();

      const wrap = (input: MIDIInput): MidiInputPortLike => {
        const existing = wrappers.get(input.id);
        if (existing) {
          return existing;
        }
        let handler: ((data: Uint8Array) => void) | null = null;
        const wrapper: MidiInputPortLike = {
          id: input.id,
          get name() {
            return input.name;
          },
          get manufacturer() {
            return input.manufacturer;
          },
          get state() {
            return input.state === 'connected' ? 'connected' : 'disconnected';
          },
          get onmidimessage() {
            return handler;
          },
          set onmidimessage(nextHandler) {
            handler = nextHandler;
            input.onmidimessage = nextHandler
              ? (event: MIDIMessageEvent) => {
                  if (event.data) {
                    nextHandler(event.data);
                  }
                }
              : null;
          },
        };
        wrappers.set(input.id, wrapper);
        return wrapper;
      };

      return {
        listInputs: () => Array.from(access.inputs.values()).map(wrap),
        getInput: (id) => {
          const input = access.inputs.get(id);
          return input ? wrap(input) : null;
        },
        setStateChangeHandler: (handler) => {
          access.onstatechange = handler
            ? (event: MIDIConnectionEvent) => {
                const port = event.port;
                if (!port || port.type !== 'input') {
                  return;
                }
                const input = access.inputs.get(port.id);
                handler(input ? wrap(input) : null);
              }
            : null;
        },
      };
    },
  };
}

function detectBrowserMidiSupport(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.requestMIDIAccess === 'function'
  );
}

export class WebMidiProvider implements MidiProvider {
  readonly backendId = 'webmidi' as const;

  private readonly environment: WebMidiEnvironment;
  private readonly hasInjectedEnvironment: boolean;
  private readonly eventHandlers = new Set<MidiEventHandler>();
  private readonly devicesHandlers = new Set<MidiDevicesChangeHandler>();

  private access: MidiAccessLike | null = null;
  private selectedInputId: string | null = null;
  private attachedPort: MidiInputPortLike | null = null;
  private initialized = false;
  private disposed = false;

  constructor(environment?: WebMidiEnvironment) {
    this.hasInjectedEnvironment = environment !== undefined;
    this.environment = environment ?? createBrowserMidiEnvironment();
  }

  isSupported(): boolean {
    return this.hasInjectedEnvironment || detectBrowserMidiSupport();
  }

  async initialize(): Promise<void> {
    this.assertNotDisposed();
    if (this.initialized) {
      return;
    }

    const access = await this.environment.requestAccess();
    this.access = access;
    access.setStateChangeHandler((port) => {
      this.handleStateChange(port);
    });
    this.initialized = true;

    if (this.selectedInputId) {
      this.attachSelectedIfConnected();
    }
    this.emitDevicesChange();
  }

  getInputs(): MidiDeviceInfo[] {
    if (!this.access) {
      return [];
    }
    return this.access.listInputs().map((port) => ({
      id: port.id,
      name: port.name === null ? port.id : port.name,
      manufacturer: port.manufacturer,
      state: port.state,
      backend: this.backendId,
    }));
  }

  selectInput(deviceId: string | null): void {
    this.assertNotDisposed();
    if (deviceId !== null && deviceId.length === 0) {
      throw new Error('ID MIDI vstupu nesmí být prázdný řetězec');
    }
    this.detachAttachedPort();
    this.selectedInputId = deviceId;
    if (deviceId !== null) {
      this.attachSelectedIfConnected();
    }
  }

  getSelectedInputId(): string | null {
    return this.selectedInputId;
  }

  onEvent(handler: MidiEventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => {
      this.eventHandlers.delete(handler);
    };
  }

  onDevicesChange(handler: MidiDevicesChangeHandler): () => void {
    this.devicesHandlers.add(handler);
    return () => {
      this.devicesHandlers.delete(handler);
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.detachAttachedPort();
    if (this.access) {
      this.access.setStateChangeHandler(null);
      this.access = null;
    }
    this.selectedInputId = null;
    this.eventHandlers.clear();
    this.devicesHandlers.clear();
    this.initialized = false;
    this.disposed = true;
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('WebMidiProvider is disposed');
    }
  }

  private attachSelectedIfConnected(): void {
    if (!this.access || !this.selectedInputId) {
      return;
    }
    const port = this.access.getInput(this.selectedInputId);
    if (!port || port.state !== 'connected') {
      return;
    }
    this.attachedPort = port;
    port.onmidimessage = (data) => {
      this.handleRawMessage(data);
    };
  }

  private detachAttachedPort(): void {
    if (this.attachedPort) {
      this.attachedPort.onmidimessage = null;
      this.attachedPort = null;
    }
  }

  private handleStateChange(port: MidiInputPortLike | null): void {
    if (port && port.id === this.selectedInputId) {
      if (port.state === 'disconnected') {
        if (this.attachedPort && this.attachedPort.id === port.id) {
          this.detachAttachedPort();
        }
      } else if (!this.attachedPort) {
        this.attachSelectedIfConnected();
      }
    }
    this.emitDevicesChange();
  }

  private handleRawMessage(data: Uint8Array): void {
    const timestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const event = parseMidiMessage(data, timestampMs);
    if (!event) {
      return;
    }
    for (const handler of this.eventHandlers) {
      handler(event);
    }
  }

  private emitDevicesChange(): void {
    const devices = this.getInputs();
    for (const handler of this.devicesHandlers) {
      handler(devices);
    }
  }
}

export type { MidiEvent };
