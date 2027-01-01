import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRESET_ID, DEFAULT_SOUND_PRESETS } from '../../config/defaultSoundPresets';
import type { ElectronAPI, NativeAudioAPI } from '../../preload/types';
import { DEFAULT_MASTER_VOLUME, useAudioStore } from '../../stores/useAudioStore';
import { useMIDIStore } from '../../stores/useMIDIStore';
import { audioRuntime } from './AudioRuntime';
import type {
  NativeMidiDeviceInfo,
  NativeRealtimeCommand,
  NativeRealtimeEvent,
} from './schemas/nativeAudio.schema';
import { CachedSoundBankLoader } from './soundBankLoader';

describe('AudioRuntime sample pack lifecycle', () => {
  beforeEach(() => {
    useAudioStore.getState().setInitialized(false);
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
    useAudioStore.getState().setError(null);
    useAudioStore.getState().resetOutputPreferences();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAudioStore.getState().setInitialized(false);
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
    useAudioStore.getState().setError(null);
    useAudioStore.getState().resetOutputPreferences();
  });

  it('evicts the uninstalled userData bank from RAM cache', async () => {
    const evictSpy = vi.spyOn(CachedSoundBankLoader.prototype, 'evictCacheEntry');

    await audioRuntime.handleSamplePackUninstalled(
      'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
      ['musescore-general-concert-grand'],
    );

    expect(evictSpy).toHaveBeenCalledTimes(1);
    expect(evictSpy).toHaveBeenCalledWith(
      'userData',
      'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
    );
  });

  it('safely switches to DEFAULT_PRESET_ID when the active preset was uninstalled', async () => {
    const evictSpy = vi.spyOn(CachedSoundBankLoader.prototype, 'evictCacheEntry');
    useAudioStore.getState().setActivePreset('musescore-general-concert-grand');

    await audioRuntime.handleSamplePackUninstalled(
      'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
      ['musescore-general-concert-grand'],
    );

    expect(evictSpy).toHaveBeenCalledTimes(1);
    expect(useAudioStore.getState().activePresetId).toBe(DEFAULT_PRESET_ID);
    expect(useAudioStore.getState().error).toBeNull();
  });

  it('keeps the active preset when a different userData preset is uninstalled', async () => {
    const loadPresetSpy = vi.spyOn(audioRuntime, 'loadPreset');
    useAudioStore.getState().setActivePreset('musescore-general-concert-grand');

    await audioRuntime.handleSamplePackUninstalled(
      'soundfonts/packs/other-pack/Other.sf3',
      ['other-pack-preset'],
    );

    expect(loadPresetSpy).not.toHaveBeenCalled();
    expect(useAudioStore.getState().activePresetId).toBe('musescore-general-concert-grand');
  });
});

describe('AudioRuntime master volume & mute', () => {
  beforeEach(() => {
    useAudioStore.getState().resetOutputPreferences();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAudioStore.getState().resetOutputPreferences();
  });

  it('forwards master volume and mute toggles to the underlying AudioEngine', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMasterVolume(0.7);
    expect(useAudioStore.getState().masterVolume).toBe(0.7);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(volumeSpy).toHaveBeenLastCalledWith(0.7);

    audioRuntime.toggleMute();
    expect(useAudioStore.getState().muted).toBe(true);
    expect(volumeSpy).toHaveBeenLastCalledWith(0);

    audioRuntime.toggleMute();
    expect(useAudioStore.getState().muted).toBe(false);
    expect(volumeSpy).toHaveBeenLastCalledWith(0.7);
  });

  it('auto-unmutes when raising volume above 0 while muted', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMuted(true);
    expect(volumeSpy).toHaveBeenLastCalledWith(0);

    audioRuntime.setMasterVolume(0.5);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(useAudioStore.getState().masterVolume).toBe(0.5);
    expect(volumeSpy).toHaveBeenLastCalledWith(0.5);
  });

  it('restores default volume when unmuting from 0%', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMasterVolume(0);
    expect(useAudioStore.getState().masterVolume).toBe(0);
    expect(volumeSpy).toHaveBeenLastCalledWith(0);

    audioRuntime.toggleMute();
    expect(useAudioStore.getState().muted).toBe(false);
    expect(useAudioStore.getState().masterVolume).toBe(DEFAULT_MASTER_VOLUME);
    expect(volumeSpy).toHaveBeenLastCalledWith(DEFAULT_MASTER_VOLUME);
  });

  it('resets audio output preferences back to default volume', () => {
    const engine = audioRuntime.getAudioEngine();
    const volumeSpy = vi.spyOn(engine, 'setMasterVolume');

    audioRuntime.setMasterVolume(0.4);
    audioRuntime.setMuted(true);
    audioRuntime.resetAudioOutputPreferences();

    expect(useAudioStore.getState().masterVolume).toBe(DEFAULT_MASTER_VOLUME);
    expect(useAudioStore.getState().muted).toBe(false);
    expect(volumeSpy).toHaveBeenLastCalledWith(DEFAULT_MASTER_VOLUME);
  });
});

function createMockElectronBridge(initialMidiDevices: NativeMidiDeviceInfo[] = []) {
  let midiDevices = [...initialMidiDevices];
  const sentCommands: NativeRealtimeCommand[] = [];
  const listeners = new Set<(event: NativeRealtimeEvent) => void>();

  const audioNative: NativeAudioAPI = {
    isAvailable: vi.fn().mockResolvedValue({
      available: true,
      reason: null,
      platform: 'win32',
    }),
    listOutputDevices: vi.fn().mockResolvedValue([]),
    listMidiInputs: vi.fn().mockImplementation(async () => [...midiDevices]),
    start: vi.fn().mockResolvedValue({
      running: true,
      driverName: 'WASAPI Exclusive',
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 128,
      estimatedLatencyMs: 2.67,
      underrunCount: 0,
      activeVoices: 0,
      cpuLoadPercent: 1.0,
      measuredAt: '2027-01-01T15:00:00.000Z',
    }),
    stop: vi.fn().mockResolvedValue(undefined),
    loadPreset: vi.fn().mockResolvedValue(undefined),
    prewarmSoundFont: vi.fn().mockResolvedValue(undefined),
    listCachedSoundFonts: vi.fn().mockResolvedValue([]),
    evictCachedSoundFont: vi.fn().mockResolvedValue(undefined),
    playTestTone: vi.fn().mockResolvedValue(undefined),
    getTelemetry: vi.fn().mockResolvedValue({
      running: false,
      driverName: null,
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 128,
      estimatedLatencyMs: 0,
      underrunCount: 0,
      activeVoices: 0,
      cpuLoadPercent: 0,
      measuredAt: '2027-01-01T15:00:00.000Z',
    }),
    resetTelemetry: vi.fn().mockResolvedValue({
      running: false,
      driverName: null,
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 128,
      estimatedLatencyMs: 0,
      underrunCount: 0,
      activeVoices: 0,
      cpuLoadPercent: 0,
      measuredAt: '2027-01-01T15:00:00.000Z',
    }),
    connectRealtimePort: vi.fn().mockResolvedValue(undefined),
    sendRealtimeCommand: vi.fn((cmd: NativeRealtimeCommand) => {
      sentCommands.push(cmd);
    }),
    onRealtimeEvent: vi.fn((listener: (event: NativeRealtimeEvent) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
  };

  const electronAPI: ElectronAPI = {
    readSampleFile: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
    getAppDataPath: vi.fn().mockResolvedValue(''),
    resolveResourcePath: vi.fn().mockResolvedValue(''),
    app: { setLocale: vi.fn().mockResolvedValue(undefined) },
    secrets: {
      isAvailable: vi.fn().mockResolvedValue(false),
      has: vi.fn().mockResolvedValue(false),
      set: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    },
    samples: {
      listInstalled: vi.fn().mockResolvedValue([]),
      downloadPack: vi.fn().mockRejectedValue(new Error('not used')),
      cancelDownload: vi.fn().mockResolvedValue(undefined),
      uninstallPack: vi.fn().mockResolvedValue(undefined),
      importLocalSoundFont: vi.fn().mockResolvedValue(null),
      onDownloadProgress: vi.fn().mockReturnValue(() => {}),
    },
    audioNative,
    platform: 'win32',
    isElectron: true,
  };

  const emitMidiDevices = (nextDevices: NativeMidiDeviceInfo[]) => {
    midiDevices = [...nextDevices];
    for (const listener of listeners) {
      listener({ type: 'midiDevices', devices: [...nextDevices] });
    }
  };

  return { electronAPI, sentCommands, emitMidiDevices };
}

describe('AudioRuntime Smart MIDI Auto-Connect & Hotplug', () => {
  const yamaha: NativeMidiDeviceInfo = {
    id: 'midir:0:P-Series-1',
    name: 'P-Series-1',
    manufacturer: null,
    state: 'connected',
  };
  const yamahaReconnected: NativeMidiDeviceInfo = {
    id: 'midir:1:P-Series-1',
    name: 'P-Series-1',
    manufacturer: null,
    state: 'connected',
  };
  const secondPort: NativeMidiDeviceInfo = {
    id: 'midir:0:loopMIDI Port',
    name: 'loopMIDI Port',
    manufacturer: null,
    state: 'connected',
  };

  beforeEach(() => {
    audioRuntime.dispose();
    useAudioStore.getState().setNativeAvailability(null);
    useAudioStore.getState().setNativeConfig({
      backend: 'native-napi-rs',
      deviceId: null,
      shareMode: 'exclusive',
      bufferFrames: 128,
      sampleRate: 48000,
    });
    useMIDIStore.getState().resetMidiPreferences();
    useMIDIStore.getState().setError(null);
  });

  afterEach(() => {
    audioRuntime.dispose();
    useMIDIStore.getState().resetMidiPreferences();
    useMIDIStore.getState().setError(null);
    useAudioStore.getState().setNativeAvailability(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('auto-connects sole MIDI keyboard on startup and remembers its name', async () => {
    const { electronAPI, sentCommands } = createMockElectronBridge([yamaha]);
    vi.stubGlobal('window', { electronAPI });

    await audioRuntime.initializeMidi({ silent: true });

    expect(useMIDIStore.getState().available).toBe(true);
    expect(useMIDIStore.getState().selectedInputId).toBe(yamaha.id);
    expect(useMIDIStore.getState().preferredDeviceName).toBe('P-Series-1');
    expect(sentCommands).toContainEqual({
      type: 'midiSelectInput',
      deviceId: yamaha.id,
    });
  });

  it('auto-connects a keyboard powered on later (live hotplug) and reconnects after power cycle', async () => {
    const { electronAPI, emitMidiDevices, sentCommands } = createMockElectronBridge([]);
    vi.stubGlobal('window', { electronAPI });

    await audioRuntime.initializeMidi({ silent: true });
    expect(useMIDIStore.getState().selectedInputId).toBeNull();

    // User turns piano ON after app launch
    emitMidiDevices([yamaha]);
    expect(useMIDIStore.getState().selectedInputId).toBe(yamaha.id);
    expect(useMIDIStore.getState().preferredDeviceName).toBe('P-Series-1');

    // User turns piano OFF
    emitMidiDevices([]);
    expect(useMIDIStore.getState().selectedInputId).toBeNull();
    expect(sentCommands[sentCommands.length - 1]).toEqual({
      type: 'midiSelectInput',
      deviceId: null,
    });

    // User turns piano back ON alongside another port -> matches preferredDeviceName even with new port ID
    emitMidiDevices([secondPort, yamahaReconnected]);
    expect(useMIDIStore.getState().selectedInputId).toBe(yamahaReconnected.id);
  });

  it('respects manual disconnect during current session and reconnects when re-enabled', async () => {
    const { electronAPI, emitMidiDevices } = createMockElectronBridge([yamaha]);
    vi.stubGlobal('window', { electronAPI });

    await audioRuntime.initializeMidi({ silent: true });
    expect(useMIDIStore.getState().selectedInputId).toBe(yamaha.id);

    // User manually selects "None"
    audioRuntime.selectMidiInput(null);
    expect(useMIDIStore.getState().selectedInputId).toBeNull();

    // Another hotplug update while piano is still plugged in must NOT hijack manual disconnect
    emitMidiDevices([yamaha, secondPort]);
    expect(useMIDIStore.getState().selectedInputId).toBeNull();

    // Toggling autoConnect back ON immediately reconnects preferred device
    audioRuntime.setMidiAutoConnect(true);
    expect(useMIDIStore.getState().selectedInputId).toBe(yamaha.id);
  });

  it('does not auto-connect when autoConnect preference is disabled', async () => {
    const { electronAPI, emitMidiDevices } = createMockElectronBridge([]);
    vi.stubGlobal('window', { electronAPI });
    audioRuntime.setMidiAutoConnect(false);

    await audioRuntime.initializeMidi({ silent: true });
    emitMidiDevices([yamaha]);

    expect(useMIDIStore.getState().inputs).toHaveLength(1);
    expect(useMIDIStore.getState().selectedInputId).toBeNull();
  });

  it('skips silent startup initialization cleanly when WebMIDI fails without setting store error', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {
      requestMIDIAccess: vi.fn().mockRejectedValue(new Error('Permission denied')),
    });

    await expect(audioRuntime.initializeMidi({ silent: true })).resolves.toBeUndefined();
    expect(useMIDIStore.getState().error).toBeNull();
  });

  it('falls back to Web MIDI when native MIDI initialization fails (e.g. GLIBC mismatch)', async () => {
    const { electronAPI } = createMockElectronBridge([]);
    electronAPI.audioNative!.connectRealtimePort = vi
      .fn()
      .mockRejectedValue(
        new Error(
          "Error invoking remote method 'audio-native:connect-port': Error: /lib/x86_64-linux-gnu/libm.so.6: version `GLIBC_2.43' not found",
        ),
      );
    vi.stubGlobal('window', { electronAPI });

    const webMidiInput = {
      id: 'web-midi-1',
      name: 'USB MIDI Keyboard',
      manufacturer: 'Test',
      state: 'connected' as const,
      onmidimessage: null,
    };
    const fakeAccess = {
      inputs: new Map([[webMidiInput.id, webMidiInput]]),
      onstatechange: null,
    };
    vi.stubGlobal('navigator', {
      requestMIDIAccess: vi.fn().mockResolvedValue(fakeAccess),
    });

    await expect(audioRuntime.initializeMidi({ silent: false })).resolves.toBeUndefined();

    const state = useMIDIStore.getState();
    expect(state.error).toBeNull();
    expect(state.initialized).toBe(true);
    expect(state.inputs).toEqual([
      {
        id: 'web-midi-1',
        name: 'USB MIDI Keyboard',
        manufacturer: 'Test',
        state: 'connected',
        backend: 'web-midi',
      },
    ]);
    expect(state.selectedInputId).toBe('web-midi-1');
  });

  it('propagates native MIDI error when native initialization fails and Web MIDI is unavailable', async () => {
    const { electronAPI } = createMockElectronBridge([]);
    electronAPI.audioNative!.connectRealtimePort = vi
      .fn()
      .mockRejectedValue(
        new Error(
          "Error invoking remote method 'audio-native:connect-port': Error: /lib/x86_64-linux-gnu/libm.so.6: version `GLIBC_2.43' not found",
        ),
      );
    vi.stubGlobal('window', { electronAPI });
    vi.stubGlobal('navigator', {});

    await expect(audioRuntime.initializeMidi({ silent: false })).rejects.toThrow(/GLIBC_2\.43/);
    expect(useMIDIStore.getState().error).toContain('GLIBC_2.43');
  });
});
