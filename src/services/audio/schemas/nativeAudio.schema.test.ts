import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NATIVE_AUDIO_CONFIG,
  NativeAudioAvailabilitySchema,
  NativeRealtimeCommandSchema,
  NativeRealtimeEventSchema,
  parseNativeAudioConfig,
  parseNativeAudioDevices,
  parseNativeTelemetrySnapshot,
} from './nativeAudio.schema';

describe('nativeAudio.schema', () => {
  it('parses defaults for empty config object', () => {
    expect(parseNativeAudioConfig({})).toEqual(DEFAULT_NATIVE_AUDIO_CONFIG);
  });

  it('validates custom native audio config', () => {
    const parsed = parseNativeAudioConfig({
      backend: 'webaudio-spessasynth',
      deviceId: 'wasapi-realtek-0',
      shareMode: 'shared-low-latency',
      bufferFrames: 256,
      sampleRate: 44100,
    });
    expect(parsed.backend).toBe('webaudio-spessasynth');
    expect(parsed.shareMode).toBe('shared-low-latency');
    expect(parsed.bufferFrames).toBe(256);
    expect(parsed.sampleRate).toBe(44100);
  });

  it('rejects unsupported buffer frame sizes and sample rates fail-fast', () => {
    expect(() => parseNativeAudioConfig({ bufferFrames: 96 })).toThrow(
      /Invalid native audio config/,
    );
    expect(() => parseNativeAudioConfig({ sampleRate: 96000 })).toThrow(
      /Invalid native audio config/,
    );
    expect(() => parseNativeAudioConfig({ deviceId: '' })).toThrow(
      /Invalid native audio config/,
    );
  });

  it('validates telemetry snapshot and rejects negative latency or CPU > 100', () => {
    const valid = parseNativeTelemetrySnapshot({
      running: true,
      driverName: 'WASAPI Exclusive',
      shareMode: 'exclusive',
      sampleRate: 48000,
      bufferFrames: 128,
      estimatedLatencyMs: 2.67,
      underrunCount: 0,
      activeVoices: 6,
      cpuLoadPercent: 12.5,
      measuredAt: '2027-01-01T14:00:00.000Z',
    });
    expect(valid.estimatedLatencyMs).toBe(2.67);

    expect(() =>
      parseNativeTelemetrySnapshot({
        ...valid,
        estimatedLatencyMs: -1,
      }),
    ).toThrow(/Invalid native telemetry snapshot/);

    expect(() =>
      parseNativeTelemetrySnapshot({
        ...valid,
        cpuLoadPercent: 150,
      }),
    ).toThrow(/Invalid native telemetry snapshot/);
  });

  it('validates audio device list and availability', () => {
    const devices = parseNativeAudioDevices([
      {
        id: 'default-out',
        name: 'Line (P-series)',
        isDefault: true,
        supportedSampleRates: [44100, 48000],
        minPeriodFrames: 128,
        defaultPeriodFrames: 480,
        supportsExclusive: true,
      },
    ]);
    expect(devices).toHaveLength(1);
    expect(devices[0].name).toBe('Line (P-series)');

    expect(
      NativeAudioAvailabilitySchema.parse({
        available: true,
        reason: null,
        platform: 'win32',
      }).available,
    ).toBe(true);
  });

  it('validates realtime commands and events', () => {
    const cmd = NativeRealtimeCommandSchema.parse({
      type: 'noteOn',
      midi: 60,
      velocity: 100,
    });
    expect(cmd.type).toBe('noteOn');

    expect(() =>
      NativeRealtimeCommandSchema.parse({
        type: 'noteOn',
        midi: 200,
        velocity: 100,
      }),
    ).toThrow();

    const evt = NativeRealtimeEventSchema.parse({
      type: 'midiEvent',
      alreadyRoutedToAudio: true,
      event: {
        type: 'pedal',
        channel: 0,
        pedal: 'sustain',
        value: 127,
        active: true,
        timestampMs: 42.5,
      },
    });
    expect(evt.type).toBe('midiEvent');
  });
});
