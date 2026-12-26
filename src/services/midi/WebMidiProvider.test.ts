import { describe, expect, it, vi } from 'vitest';
import {
  WebMidiProvider,
  type MidiAccessLike,
  type MidiInputPortLike,
  type WebMidiEnvironment,
} from './WebMidiProvider';
import type { MidiDeviceInfo, MidiEvent } from './ports/MidiProvider';

class FakePort implements MidiInputPortLike {
  readonly id: string;
  readonly name: string | null;
  readonly manufacturer: string | null;
  state: 'connected' | 'disconnected';
  onmidimessage: ((data: Uint8Array) => void) | null = null;

  constructor(
    id: string,
    name: string | null,
    manufacturer: string | null,
    state: 'connected' | 'disconnected' = 'connected',
  ) {
    this.id = id;
    this.name = name;
    this.manufacturer = manufacturer;
    this.state = state;
  }
}

class FakeAccess implements MidiAccessLike {
  readonly ports = new Map<string, MidiInputPortLike>();
  stateChangeHandler: ((port: MidiInputPortLike | null) => void) | null = null;

  listInputs(): MidiInputPortLike[] {
    return Array.from(this.ports.values());
  }

  getInput(id: string): MidiInputPortLike | null {
    return this.ports.get(id) ?? null;
  }

  setStateChangeHandler(handler: ((port: MidiInputPortLike | null) => void) | null): void {
    this.stateChangeHandler = handler;
  }

  emitStateChange(port: MidiInputPortLike | null): void {
    this.stateChangeHandler?.(port);
  }
}

function createProvider(): { provider: WebMidiProvider; access: FakeAccess } {
  const access = new FakeAccess();
  const environment: WebMidiEnvironment = {
    requestAccess: vi.fn().mockResolvedValue(access),
  };
  return { provider: new WebMidiProvider(environment), access };
}

describe('WebMidiProvider', () => {
  it('reports support and lists inputs after initialize', async () => {
    const { provider, access } = createProvider();
    access.ports.set('piano', new FakePort('piano', 'Digital Piano', 'Yamaha'));
    const devicesHandler = vi.fn<(devices: MidiDeviceInfo[]) => void>();
    provider.onDevicesChange(devicesHandler);

    expect(provider.isSupported()).toBe(true);
    expect(provider.getInputs()).toEqual([]);

    await provider.initialize();

    expect(provider.getInputs()).toEqual([
      {
        id: 'piano',
        name: 'Digital Piano',
        manufacturer: 'Yamaha',
        state: 'connected',
        backend: 'webmidi',
      },
    ]);
    expect(devicesHandler).toHaveBeenCalledTimes(1);
    provider.dispose();
  });

  it('falls back to port id when input name is null', async () => {
    const { provider, access } = createProvider();
    access.ports.set('generic', new FakePort('generic', null, null));
    await provider.initialize();

    expect(provider.getInputs()[0]?.name).toBe('generic');
    expect(provider.getInputs()[0]?.manufacturer).toBeNull();
    provider.dispose();
  });

  it('forwards parsed events from selected input', async () => {
    const { provider, access } = createProvider();
    const port = new FakePort('piano', 'Piano', 'Yamaha');
    access.ports.set(port.id, port);
    await provider.initialize();

    const events: MidiEvent[] = [];
    const unsubscribe = provider.onEvent((event) => events.push(event));
    provider.selectInput('piano');
    expect(provider.getSelectedInputId()).toBe('piano');
    expect(port.onmidimessage).not.toBeNull();

    port.onmidimessage?.(new Uint8Array([0x90, 60, 100]));
    port.onmidimessage?.(new Uint8Array([0xb0, 64, 127]));

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ type: 'noteOn', channel: 0, note: 60, velocity: 100 });
    expect(events[1]).toMatchObject({
      type: 'pedal',
      pedal: 'sustain',
      value: 127,
      active: true,
    });
    expect(events[0]?.timestampMs).toBeGreaterThanOrEqual(0);

    unsubscribe();
    port.onmidimessage?.(new Uint8Array([0x80, 60, 0]));
    expect(events).toHaveLength(2);
    provider.dispose();
  });

  it('ignores unsupported messages and non-input ports', async () => {
    const { provider, access } = createProvider();
    const port = new FakePort('piano', 'Piano', 'Yamaha');
    access.ports.set(port.id, port);
    await provider.initialize();
    const handler = vi.fn();
    provider.onEvent(handler);
    provider.selectInput('piano');

    port.onmidimessage?.(new Uint8Array([0xa0, 60, 100]));
    access.emitStateChange(null);
    expect(handler).not.toHaveBeenCalled();
    provider.dispose();
  });

  it('handles hotplug disconnect and auto-reconnect of selected input', async () => {
    const { provider, access } = createProvider();
    const port = new FakePort('piano', 'Piano', 'Yamaha');
    access.ports.set(port.id, port);
    await provider.initialize();
    const devicesHandler = vi.fn<(devices: MidiDeviceInfo[]) => void>();
    provider.onDevicesChange(devicesHandler);

    provider.selectInput('piano');
    expect(port.onmidimessage).not.toBeNull();

    port.state = 'disconnected';
    access.emitStateChange(port);
    expect(port.onmidimessage).toBeNull();
    expect(devicesHandler).toHaveBeenCalledTimes(1);
    expect(devicesHandler.mock.calls[0]?.[0][0]?.state).toBe('disconnected');

    const events: MidiEvent[] = [];
    provider.onEvent((event) => events.push(event));

    port.state = 'connected';
    access.emitStateChange(port);
    expect(port.onmidimessage).not.toBeNull();
    expect(devicesHandler).toHaveBeenCalledTimes(2);
    expect(provider.getSelectedInputId()).toBe('piano');

    port.onmidimessage?.(new Uint8Array([0x90, 62, 80]));
    expect(events).toHaveLength(1);
    provider.dispose();
  });

  it('notifies devices list on hotplug of a new device', async () => {
    const { provider, access } = createProvider();
    await provider.initialize();
    const devicesHandler = vi.fn<(devices: MidiDeviceInfo[]) => void>();
    provider.onDevicesChange(devicesHandler);

    const added = new FakePort('keyboard', 'Keyboard', 'Roland');
    access.ports.set(added.id, added);
    access.emitStateChange(added);

    expect(devicesHandler).toHaveBeenCalledTimes(1);
    expect(devicesHandler.mock.calls[0]?.[0]).toHaveLength(1);
    expect(devicesHandler.mock.calls[0]?.[0][0]?.id).toBe('keyboard');
    provider.dispose();
  });

  it('detaches handlers and rejects use after dispose', async () => {
    const { provider, access } = createProvider();
    const port = new FakePort('piano', 'Piano', 'Yamaha');
    access.ports.set(port.id, port);
    await provider.initialize();
    provider.selectInput('piano');

    provider.dispose();
    provider.dispose();

    expect(port.onmidimessage).toBeNull();
    expect(access.stateChangeHandler).toBeNull();
    expect(provider.getSelectedInputId()).toBeNull();
    expect(() => provider.selectInput('piano')).toThrow(/disposed/);
    await expect(provider.initialize()).rejects.toThrow(/disposed/);
  });

  it('rejects empty device id', async () => {
    const { provider } = createProvider();
    await provider.initialize();
    expect(() => provider.selectInput('')).toThrow(/prázdný/);
    provider.dispose();
  });
});
