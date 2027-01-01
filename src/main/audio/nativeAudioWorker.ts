import type { MessagePortMain } from 'electron';
import { createRequire } from 'node:module';
import {
  NativeAudioConfigSchema,
  NativeMidiEventPayloadSchema,
  NativeRealtimeCommandSchema,
  parseNativeAudioDevices,
  type NativeMidiDeviceInfo,
  type NativeRealtimeEvent,
  type NativeTelemetrySnapshot,
} from '../../services/audio/schemas/nativeAudio.schema';
import { DspFxChainConfigSchema } from '../../services/audio/schemas/soundPreset.schema';

interface NativeAddonInstance {
  listOutputDevicesJson(): string;
  listMidiInputsJson(): string;
  setMidiEventCallback(callback: ((err: Error | null, payload: string) => void) | null): void;
  selectMidiInput(deviceId: string | null): void;
  startJson(configJson: string): string;
  stop(): void;
  loadPresetJson(presetJson: string): void;
  prewarmSoundfont(path: string): void;
  listCachedSoundfontsJson(): string;
  evictCachedSoundfont(path: string): void;
  noteOn(midi: number, velocity: number): void;
  noteOff(midi: number): void;
  setPedal(pedal: string, value: number): void;
  stopAllNotes(force: boolean): void;
  setMasterVolume(volume: number): void;
  updateFxJson(fxJson: string): void;
  playTestTone(): void;
  getTelemetryJson(): string;
  resetTelemetry(): void;
  dispose(): void;
}

interface NativeAddonModule {
  NativeAudioAddon: new () => NativeAddonInstance;
}

interface WorkerInitMessage {
  type: 'init';
  addonPath: string;
}

interface WorkerAttachPortMessage {
  type: 'attach-port';
}

interface WorkerRpcMessage {
  type: 'rpc';
  id: number;
  method: string;
  payload?: unknown;
}

type ParentIncomingMessage = WorkerInitMessage | WorkerAttachPortMessage | WorkerRpcMessage;

const MIDI_HOTPLUG_POLL_MS = 1500;

let addon: NativeAddonInstance | null = null;
let realtimePort: MessagePortMain | null = null;
let streamRunning = false;
let lastMidiDevicesJson = '';
let midiPollTimer: ReturnType<typeof setInterval> | null = null;

function requireAddon(): NativeAddonInstance {
  if (!addon) {
    throw new Error('Native audio addon has not been initialized');
  }
  return addon;
}

function sendRealtimeEvent(event: NativeRealtimeEvent): void {
  if (!realtimePort) {
    return;
  }
  try {
    realtimePort.postMessage(event);
  } catch {
    // Port may already be closing on renderer reload
  }
}

function buildTelemetrySnapshot(instance: NativeAddonInstance): NativeTelemetrySnapshot {
  const raw = JSON.parse(instance.getTelemetryJson()) as Omit<NativeTelemetrySnapshot, 'measuredAt'>;
  streamRunning = Boolean(raw.running);
  return {
    ...raw,
    measuredAt: new Date().toISOString(),
  };
}

function parseMidiDevicesList(instance: NativeAddonInstance): NativeMidiDeviceInfo[] {
  const parsed = JSON.parse(instance.listMidiInputsJson()) as NativeMidiDeviceInfo[];
  return Array.isArray(parsed) ? parsed : [];
}

function startMidiHotplugPolling(): void {
  if (midiPollTimer !== null) {
    return;
  }
  midiPollTimer = setInterval(() => {
    if (!addon || !realtimePort) {
      return;
    }
    try {
      const json = addon.listMidiInputsJson();
      if (json !== lastMidiDevicesJson) {
        lastMidiDevicesJson = json;
        const devices = JSON.parse(json) as NativeMidiDeviceInfo[];
        sendRealtimeEvent({
          type: 'midiDevices',
          devices,
        });
      }
    } catch {
      // Ignore transient MIDI scan failure
    }
  }, MIDI_HOTPLUG_POLL_MS);
}

function stopMidiHotplugPolling(): void {
  if (midiPollTimer !== null) {
    clearInterval(midiPollTimer);
    midiPollTimer = null;
  }
}

function attachMidiCallback(instance: NativeAddonInstance): void {
  instance.setMidiEventCallback((err, payload) => {
    if (err) {
      sendRealtimeEvent({
        type: 'error',
        code: 'MIDI_CALLBACK_ERROR',
        message: err.message,
      });
      return;
    }
    try {
      const parsedJson: unknown = JSON.parse(payload);
      const validated = NativeMidiEventPayloadSchema.parse(parsedJson);
      sendRealtimeEvent({
        type: 'midiEvent',
        event: validated,
        alreadyRoutedToAudio: streamRunning,
      });
    } catch {
      // Drop malformed MIDI payloads safely
    }
  });
}

function handleRealtimeCommand(rawData: unknown): void {
  const instance = addon;
  if (!instance) {
    return;
  }
  const parsed = NativeRealtimeCommandSchema.safeParse(rawData);
  if (!parsed.success) {
    sendRealtimeEvent({
      type: 'error',
      code: 'INVALID_COMMAND',
      message: parsed.error.message,
    });
    return;
  }
  const cmd = parsed.data;
  try {
    switch (cmd.type) {
      case 'noteOn':
        instance.noteOn(cmd.midi, cmd.velocity);
        break;
      case 'noteOff':
        instance.noteOff(cmd.midi);
        break;
      case 'pedal':
        instance.setPedal(cmd.pedal, cmd.value);
        break;
      case 'stopAll':
        instance.stopAllNotes(cmd.force);
        break;
      case 'setMasterVolume':
        instance.setMasterVolume(cmd.volume);
        break;
      case 'updateFx':
        instance.updateFxJson(JSON.stringify(DspFxChainConfigSchema.parse(cmd.fx)));
        break;
      case 'playTestTone':
        instance.playTestTone();
        break;
      case 'midiSelectInput':
        instance.selectMidiInput(cmd.deviceId);
        break;
      case 'midiRefreshInputs': {
        const devices = parseMidiDevicesList(instance);
        lastMidiDevicesJson = JSON.stringify(devices);
        sendRealtimeEvent({
          type: 'midiDevices',
          devices,
        });
        break;
      }
      case 'resetTelemetry':
        instance.resetTelemetry();
        sendRealtimeEvent({
          type: 'telemetry',
          snapshot: buildTelemetrySnapshot(instance),
        });
        break;
    }
  } catch (error) {
    sendRealtimeEvent({
      type: 'error',
      code: 'NATIVE_COMMAND_FAILED',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function handleRpc(method: string, payload: unknown): unknown {
  const instance = requireAddon();
  switch (method) {
    case 'listOutputDevices': {
      const raw: unknown = JSON.parse(instance.listOutputDevicesJson());
      return parseNativeAudioDevices(raw);
    }
    case 'listMidiInputs':
      return parseMidiDevicesList(instance);
    case 'start': {
      const config = NativeAudioConfigSchema.parse(payload);
      const raw = JSON.parse(
        instance.startJson(
          JSON.stringify({
            deviceId: config.deviceId,
            shareMode: config.shareMode,
            bufferFrames: config.bufferFrames,
            sampleRate: config.sampleRate,
          }),
        ),
      ) as Omit<NativeTelemetrySnapshot, 'measuredAt'>;
      streamRunning = Boolean(raw.running);
      const snapshot: NativeTelemetrySnapshot = {
        ...raw,
        measuredAt: new Date().toISOString(),
      };
      sendRealtimeEvent({ type: 'telemetry', snapshot });
      return snapshot;
    }
    case 'stop':
      instance.stop();
      streamRunning = false;
      return null;
    case 'loadPreset':
      instance.loadPresetJson(JSON.stringify(payload));
      return null;
    case 'prewarmSoundFont': {
      if (typeof payload !== 'string' || payload.trim() === '') {
        throw new Error('prewarmSoundFont requires a non-empty resolved path');
      }
      instance.prewarmSoundfont(payload);
      return null;
    }
    case 'listCachedSoundFonts': {
      const raw: unknown = JSON.parse(instance.listCachedSoundfontsJson());
      return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
    }
    case 'evictCachedSoundFont': {
      if (typeof payload !== 'string' || payload.trim() === '') {
        throw new Error('evictCachedSoundFont requires a non-empty resolved path');
      }
      instance.evictCachedSoundfont(payload);
      return null;
    }
    case 'playTestTone':
      instance.playTestTone();
      return null;
    case 'getTelemetry':
      return buildTelemetrySnapshot(instance);
    case 'resetTelemetry':
      instance.resetTelemetry();
      return buildTelemetrySnapshot(instance);
    case 'dispose':
      stopMidiHotplugPolling();
      instance.dispose();
      streamRunning = false;
      return null;
    default:
      throw new Error(`Unknown native audio worker RPC method: ${method}`);
  }
}

const parentPort = process.parentPort;
if (parentPort) {
  parentPort.on('message', (event) => {
    const message = event.data as ParentIncomingMessage | undefined;
    if (!message || typeof message !== 'object') {
      return;
    }

    if (message.type === 'init') {
      try {
        const nodeRequire = createRequire(import.meta.url);
        const mod = nodeRequire(message.addonPath) as NativeAddonModule;
        if (typeof mod.NativeAudioAddon !== 'function') {
          throw new Error('Loaded native module does not export NativeAudioAddon');
        }
        addon = new mod.NativeAudioAddon();
        attachMidiCallback(addon);
        parentPort.postMessage({ type: 'init-result', ok: true });
      } catch (error) {
        parentPort.postMessage({
          type: 'init-result',
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return;
    }

    if (message.type === 'attach-port') {
      const nextPort = event.ports[0];
      if (!nextPort) {
        return;
      }
      if (realtimePort) {
        try {
          realtimePort.close();
        } catch {
          // Ignore close error on replaced port
        }
      }
      realtimePort = nextPort;
      realtimePort.on('message', (portEvent) => {
        handleRealtimeCommand(portEvent.data);
      });
      realtimePort.on('close', () => {
        if (realtimePort === nextPort) {
          realtimePort = null;
        }
      });
      realtimePort.start();
      startMidiHotplugPolling();
      if (addon) {
        try {
          const devices = parseMidiDevicesList(addon);
          lastMidiDevicesJson = JSON.stringify(devices);
          sendRealtimeEvent({ type: 'midiDevices', devices });
        } catch {
          // Initial scan failure will be retried on poll
        }
      }
      return;
    }

    if (message.type === 'rpc') {
      try {
        const value = handleRpc(message.method, message.payload);
        parentPort.postMessage({
          type: 'rpc-result',
          id: message.id,
          ok: true,
          value,
        });
      } catch (error) {
        parentPort.postMessage({
          type: 'rpc-result',
          id: message.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  });
}
