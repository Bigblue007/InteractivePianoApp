import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SOUND_PRESETS } from '../../config/defaultSoundPresets';
import type { NativeAudioAPI } from '../../preload/types';
import { NativeAudioEngine } from './NativeAudioEngine';
import type { NativeRealtimeCommand, NativeRealtimeEvent } from './schemas/nativeAudio.schema';

function createMockNativeApi() {
  const sentCommands: NativeRealtimeCommand[] = [];
  let eventListener: ((event: NativeRealtimeEvent) => void) | null = null;

  const api: NativeAudioAPI = {
    isAvailable: vi.fn().mockResolvedValue({
      available: true,
      reason: null,
      platform: 'win32',
    }),
    listOutputDevices: vi.fn().mockResolvedValue([]),
    listMidiInputs: vi.fn().mockResolvedValue([]),
    start: vi.fn().mockResolvedValue({
      running: true,
      driverName: 'WASAPI Exclusive (Headphones)',
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 144,
      estimatedLatencyMs: 3.0,
      underrunCount: 0,
      activeVoices: 0,
      cpuLoadPercent: 4.2,
      measuredAt: '2027-01-01T14:00:00.000Z',
    }),
    stop: vi.fn().mockResolvedValue(undefined),
    loadPreset: vi.fn().mockResolvedValue(undefined),
    prewarmSoundFont: vi.fn().mockResolvedValue(undefined),
    listCachedSoundFonts: vi.fn().mockResolvedValue([]),
    evictCachedSoundFont: vi.fn().mockResolvedValue(undefined),
    playTestTone: vi.fn().mockResolvedValue(undefined),
    getTelemetry: vi.fn().mockResolvedValue({
      running: true,
      driverName: 'WASAPI Exclusive (Headphones)',
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 144,
      estimatedLatencyMs: 3.0,
      underrunCount: 1,
      activeVoices: 4,
      cpuLoadPercent: 8.5,
      measuredAt: '2027-01-01T14:00:05.000Z',
    }),
    resetTelemetry: vi.fn().mockResolvedValue({
      running: true,
      driverName: 'WASAPI Exclusive (Headphones)',
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 144,
      estimatedLatencyMs: 3.0,
      underrunCount: 0,
      activeVoices: 0,
      cpuLoadPercent: 2.0,
      measuredAt: '2027-01-01T14:00:10.000Z',
    }),
    connectRealtimePort: vi.fn().mockResolvedValue(undefined),
    sendRealtimeCommand: vi.fn((cmd: NativeRealtimeCommand) => {
      sentCommands.push(cmd);
    }),
    onRealtimeEvent: vi.fn((listener: (event: NativeRealtimeEvent) => void) => {
      eventListener = listener;
      return () => {
        eventListener = null;
      };
    }),
  };

  return {
    api,
    sentCommands,
    emitEvent: (event: NativeRealtimeEvent) => eventListener?.(event),
  };
}

describe('NativeAudioEngine', () => {
  it('initializes, loads preset, dispatches realtime commands, and reports low-latency telemetry', async () => {
    const { api, sentCommands } = createMockNativeApi();
    const engine = new NativeAudioEngine({ api });

    await engine.initialize();
    expect(engine.getState()).toBe('ready');

    const stats = engine.getLatencyStats();
    expect(stats.backend).toBe('native-napi-rs');
    expect(stats.totalEstimatedLatencyMs).toBe(3.0);
    expect(stats.exceedsNativeTriggerThreshold).toBe(false);
    expect(stats.bufferFrames).toBe(144);

    await engine.loadPreset(DEFAULT_SOUND_PRESETS[0]);
    expect(engine.getActivePreset()?.id).toBe(DEFAULT_SOUND_PRESETS[0].id);

    engine.noteOn(60, 100);
    engine.noteOff(60);
    engine.setPedal('sustain', 127);
    engine.setMasterVolume(0.8);
    engine.playTestTone();

    expect(sentCommands).toEqual([
      { type: 'setMasterVolume', volume: 1 },
      { type: 'noteOn', midi: 60, velocity: 100 },
      { type: 'noteOff', midi: 60 },
      { type: 'pedal', pedal: 'sustain', value: 127 },
      { type: 'setMasterVolume', volume: 0.8 },
      { type: 'playTestTone' },
    ]);

    const refreshed = await engine.refreshTelemetryAsync();
    expect(refreshed.underrunCount).toBe(1);
    expect(refreshed.activeVoices).toBe(4);

    engine.dispose();
    expect(engine.getState()).toBe('disposed');
  });

  it('rejects out-of-range MIDI values and master volume fail-fast', async () => {
    const { api } = createMockNativeApi();
    const engine = new NativeAudioEngine({ api });
    await engine.initialize();

    expect(() => engine.noteOn(128, 100)).toThrow();
    expect(() => engine.setMasterVolume(2.5)).toThrow(RangeError);
    engine.dispose();
  });
});
