import { z } from 'zod';
import {
  DspFxChainConfigSchema,
  MidiChannelSchema,
  MidiNoteSchema,
  MidiVelocitySchema,
} from './soundPreset.schema';

export const AudioBackendPreferenceSchema = z.enum([
  'webaudio-spessasynth',
  'native-napi-rs',
]);

export const NativeShareModeSchema = z.enum([
  'exclusive',
  'shared-low-latency',
]);

export const NativeBufferFramesSchema = z.union([
  z.literal(64),
  z.literal(128),
  z.literal(256),
  z.literal(512),
  z.literal(1024),
]);

export const NativeSampleRateSchema = z.union([
  z.literal(44100),
  z.literal(48000),
]);

export const NativePedalSchema = z.enum(['sustain', 'sostenuto', 'soft']);

export const DEFAULT_NATIVE_AUDIO_CONFIG = {
  backend: 'native-napi-rs' as const,
  deviceId: null as string | null,
  shareMode: 'exclusive' as const,
  bufferFrames: 128 as const,
  sampleRate: 48000 as const,
};

export const NativeAudioConfigSchema = z.object({
  backend: AudioBackendPreferenceSchema.default(DEFAULT_NATIVE_AUDIO_CONFIG.backend),
  deviceId: z.string().min(1).max(256).nullable().default(DEFAULT_NATIVE_AUDIO_CONFIG.deviceId),
  shareMode: NativeShareModeSchema.default(DEFAULT_NATIVE_AUDIO_CONFIG.shareMode),
  bufferFrames: NativeBufferFramesSchema.default(DEFAULT_NATIVE_AUDIO_CONFIG.bufferFrames),
  sampleRate: NativeSampleRateSchema.default(DEFAULT_NATIVE_AUDIO_CONFIG.sampleRate),
});

export const NativeAudioAvailabilitySchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable(),
  platform: z.string().min(1),
});

export const NativeAudioDeviceInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  isDefault: z.boolean(),
  supportedSampleRates: z.array(z.number().int().positive()),
  minPeriodFrames: z.number().int().positive().nullable(),
  defaultPeriodFrames: z.number().int().positive().nullable(),
  supportsExclusive: z.boolean(),
});

export const NativeMidiDeviceInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  manufacturer: z.string().nullable(),
  state: z.enum(['connected', 'disconnected']),
});

export const NativeTelemetrySnapshotSchema = z.object({
  running: z.boolean(),
  driverName: z.string(),
  shareMode: NativeShareModeSchema,
  sampleRate: z.number().int().positive(),
  bufferFrames: z.number().int().positive(),
  estimatedLatencyMs: z.number().nonnegative(),
  underrunCount: z.number().int().nonnegative(),
  activeVoices: z.number().int().nonnegative(),
  cpuLoadPercent: z.number().min(0).max(100),
  measuredAt: z.string().min(1),
});

export const NativeMidiEventPayloadSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('noteOn'),
    channel: MidiChannelSchema,
    note: MidiNoteSchema,
    velocity: MidiVelocitySchema,
    timestampMs: z.number().finite(),
  }),
  z.object({
    type: z.literal('noteOff'),
    channel: MidiChannelSchema,
    note: MidiNoteSchema,
    timestampMs: z.number().finite(),
  }),
  z.object({
    type: z.literal('pedal'),
    channel: MidiChannelSchema,
    pedal: NativePedalSchema,
    value: MidiVelocitySchema,
    active: z.boolean(),
    timestampMs: z.number().finite(),
  }),
  z.object({
    type: z.literal('controlChange'),
    channel: MidiChannelSchema,
    controller: z.number().int().min(0).max(127),
    value: MidiVelocitySchema,
    timestampMs: z.number().finite(),
  }),
  z.object({
    type: z.literal('pitchBend'),
    channel: MidiChannelSchema,
    value: z.number().int().min(-8192).max(8191),
    timestampMs: z.number().finite(),
  }),
]);

export const NativeRealtimeCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('noteOn'),
    midi: MidiNoteSchema,
    velocity: MidiVelocitySchema,
  }),
  z.object({
    type: z.literal('noteOff'),
    midi: MidiNoteSchema,
  }),
  z.object({
    type: z.literal('pedal'),
    pedal: NativePedalSchema,
    value: MidiVelocitySchema,
  }),
  z.object({
    type: z.literal('stopAll'),
    force: z.boolean(),
  }),
  z.object({
    type: z.literal('setMasterVolume'),
    volume: z.number().finite().min(0).max(2),
  }),
  z.object({
    type: z.literal('updateFx'),
    fx: DspFxChainConfigSchema,
  }),
  z.object({
    type: z.literal('playTestTone'),
  }),
  z.object({
    type: z.literal('midiSelectInput'),
    deviceId: z.string().min(1).max(256).nullable(),
  }),
  z.object({
    type: z.literal('midiRefreshInputs'),
  }),
  z.object({
    type: z.literal('resetTelemetry'),
  }),
]);

export const NativeRealtimeEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('midiEvent'),
    event: NativeMidiEventPayloadSchema,
    alreadyRoutedToAudio: z.boolean(),
  }),
  z.object({
    type: z.literal('midiDevices'),
    devices: z.array(NativeMidiDeviceInfoSchema),
  }),
  z.object({
    type: z.literal('telemetry'),
    snapshot: NativeTelemetrySnapshotSchema,
  }),
  z.object({
    type: z.literal('error'),
    code: z.string().min(1),
    message: z.string().min(1),
  }),
]);

export type AudioBackendPreference = z.infer<typeof AudioBackendPreferenceSchema>;
export type NativeShareMode = z.infer<typeof NativeShareModeSchema>;
export type NativeBufferFrames = z.infer<typeof NativeBufferFramesSchema>;
export type NativeSampleRate = z.infer<typeof NativeSampleRateSchema>;
export type NativeAudioConfig = z.infer<typeof NativeAudioConfigSchema>;
export type NativeAudioAvailability = z.infer<typeof NativeAudioAvailabilitySchema>;
export type NativeAudioDeviceInfo = z.infer<typeof NativeAudioDeviceInfoSchema>;
export type NativeMidiDeviceInfo = z.infer<typeof NativeMidiDeviceInfoSchema>;
export type NativeTelemetrySnapshot = z.infer<typeof NativeTelemetrySnapshotSchema>;
export type NativeMidiEventPayload = z.infer<typeof NativeMidiEventPayloadSchema>;
export type NativeRealtimeCommand = z.infer<typeof NativeRealtimeCommandSchema>;
export type NativeRealtimeEvent = z.infer<typeof NativeRealtimeEventSchema>;

export function parseNativeAudioConfig(input: unknown): NativeAudioConfig {
  const result = NativeAudioConfigSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid native audio config: ${details}`);
  }
  return result.data;
}

export function parseNativeTelemetrySnapshot(input: unknown): NativeTelemetrySnapshot {
  const result = NativeTelemetrySnapshotSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid native telemetry snapshot: ${details}`);
  }
  return result.data;
}

export function parseNativeAudioDevices(input: unknown): NativeAudioDeviceInfo[] {
  const result = z.array(NativeAudioDeviceInfoSchema).safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid native audio device list: ${details}`);
  }
  return result.data;
}
