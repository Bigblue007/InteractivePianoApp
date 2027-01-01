import type { NativeAudioAPI } from '../../preload/types';
import { logger } from '../../utils/logger';
import { NATIVE_TRIGGER_FALLBACK_TOTAL_MS } from './latencyMonitor';
import type {
  AudioEngine,
  AudioEngineState,
  AudioLatencyStats,
  PedalType,
} from './ports/AudioEngine';
import {
  DEFAULT_NATIVE_AUDIO_CONFIG,
  parseNativeAudioConfig,
  parseNativeTelemetrySnapshot,
  type NativeAudioConfig,
  type NativeRealtimeEvent,
  type NativeTelemetrySnapshot,
} from './schemas/nativeAudio.schema';
import {
  DspFxChainConfigSchema,
  MidiNoteSchema,
  MidiVelocitySchema,
  parseSoundPreset,
  type DspFxChainConfig,
  type SoundPreset,
} from './schemas/soundPreset.schema';

const MAX_MASTER_VOLUME = 2.0;

export interface NativeAudioEngineOptions {
  api?: NativeAudioAPI;
  config?: NativeAudioConfig;
  onTelemetryUpdate?: (stats: AudioLatencyStats) => void;
}

function getDefaultNativeApi(): NativeAudioAPI {
  if (typeof window === 'undefined' || !window.electronAPI?.audioNative) {
    throw new Error('Native audio Electron IPC API is not available in this environment');
  }
  return window.electronAPI.audioNative;
}

export function telemetrySnapshotToLatencyStats(
  snapshot: NativeTelemetrySnapshot,
): AudioLatencyStats {
  const estimatedMs = snapshot.estimatedLatencyMs;
  return {
    backend: 'native-napi-rs',
    sampleRate: snapshot.sampleRate,
    baseLatencyMs: 0,
    outputLatencyMs: estimatedMs,
    totalEstimatedLatencyMs: estimatedMs,
    playbackStatsSupported: true,
    averageLatencyMs: estimatedMs,
    minimumLatencyMs: estimatedMs,
    maximumLatencyMs: estimatedMs,
    underrunCount: snapshot.underrunCount,
    totalDurationSec: null,
    exceedsNativeTriggerThreshold: estimatedMs > NATIVE_TRIGGER_FALLBACK_TOTAL_MS,
    measuredAt: snapshot.measuredAt,
    driverName: snapshot.driverName,
    shareMode: snapshot.shareMode,
    bufferFrames: snapshot.bufferFrames,
    activeVoices: snapshot.activeVoices,
    cpuLoadPercent: snapshot.cpuLoadPercent,
  };
}

export class NativeAudioEngine implements AudioEngine {
  readonly backendId = 'native-napi-rs' as const;

  private readonly api: NativeAudioAPI;
  private readonly onTelemetryUpdate?: (stats: AudioLatencyStats) => void;
  private config: NativeAudioConfig;
  private state: AudioEngineState = 'uninitialized';
  private activePreset: SoundPreset | null = null;
  private masterVolume = 1.0;
  private lastTelemetry: NativeTelemetrySnapshot | null = null;
  private unsubscribeEvents: (() => void) | null = null;

  constructor(options: NativeAudioEngineOptions = {}) {
    this.api = options.api ?? getDefaultNativeApi();
    this.config = parseNativeAudioConfig(options.config ?? DEFAULT_NATIVE_AUDIO_CONFIG);
    this.onTelemetryUpdate = options.onTelemetryUpdate;
  }

  getState(): AudioEngineState {
    return this.state;
  }

  getConfig(): NativeAudioConfig {
    return { ...this.config };
  }

  async initialize(): Promise<void> {
    if (this.state === 'disposed') {
      throw new Error('NativeAudioEngine is disposed');
    }
    if (this.state === 'ready' || this.state === 'initializing') {
      return;
    }

    this.state = 'initializing';
    try {
      await this.api.connectRealtimePort();
      this.attachEventListener();
      const rawTelemetry = await this.api.start(this.config);
      this.lastTelemetry = parseNativeTelemetrySnapshot(rawTelemetry);
      this.api.sendRealtimeCommand({
        type: 'setMasterVolume',
        volume: this.masterVolume,
      });
      this.state = 'ready';
      this.onTelemetryUpdate?.(this.getLatencyStats());
      logger.info(
        'NativeAudioEngine',
        `Initialized ${this.lastTelemetry.driverName} (${String(this.lastTelemetry.sampleRate)} Hz, ${String(this.lastTelemetry.bufferFrames)} frames, ~${this.lastTelemetry.estimatedLatencyMs.toFixed(2)} ms)`,
      );
    } catch (error) {
      this.state = 'error';
      logger.error('NativeAudioEngine', 'Native audio initialization failed', error);
      throw error;
    }
  }

  async reconfigure(nextConfig: NativeAudioConfig): Promise<void> {
    if (this.state === 'disposed') {
      throw new Error('NativeAudioEngine is disposed');
    }
    const validated = parseNativeAudioConfig(nextConfig);
    this.config = validated;
    if (this.state === 'uninitialized') {
      return;
    }
    const rawTelemetry = await this.api.start(validated);
    this.lastTelemetry = parseNativeTelemetrySnapshot(rawTelemetry);
    this.api.sendRealtimeCommand({
      type: 'setMasterVolume',
      volume: this.masterVolume,
    });
    this.state = 'ready';
    this.onTelemetryUpdate?.(this.getLatencyStats());
  }

  async loadPreset(preset: SoundPreset): Promise<void> {
    if (this.state === 'disposed') {
      throw new Error('NativeAudioEngine is disposed');
    }
    if (this.state !== 'ready') {
      throw new Error('NativeAudioEngine is not initialized');
    }

    const validatedPreset = parseSoundPreset(preset);
    const previousState = this.state;
    this.state = 'loading-preset';
    try {
      await this.api.loadPreset(validatedPreset);
      this.activePreset = validatedPreset;
      this.state = 'ready';
      logger.info('NativeAudioEngine', `Loaded preset: ${validatedPreset.name}`);
    } catch (error) {
      this.state = previousState === 'ready' && this.activePreset ? 'ready' : 'error';
      logger.error('NativeAudioEngine', `Failed to load preset ${validatedPreset.id}`, error);
      throw error;
    }
  }

  getActivePreset(): SoundPreset | null {
    return this.activePreset;
  }

  updateFx(fx: DspFxChainConfig): void {
    const validatedFx = DspFxChainConfigSchema.parse(fx);
    if (this.state !== 'ready') {
      throw new Error('NativeAudioEngine is not ready');
    }
    this.api.sendRealtimeCommand({ type: 'updateFx', fx: validatedFx });
    if (this.activePreset) {
      this.activePreset = {
        ...this.activePreset,
        fx: validatedFx,
      };
    }
  }

  setMasterVolume(volume: number): void {
    if (!Number.isFinite(volume) || volume < 0 || volume > MAX_MASTER_VOLUME) {
      throw new RangeError(
        `Master volume must be within 0..${String(MAX_MASTER_VOLUME)} (received: ${String(volume)})`,
      );
    }
    this.masterVolume = volume;
    if (this.state === 'ready' || this.state === 'loading-preset') {
      this.api.sendRealtimeCommand({ type: 'setMasterVolume', volume });
    }
  }

  noteOn(midi: number, velocity: number): void {
    const note = MidiNoteSchema.parse(midi);
    const vel = MidiVelocitySchema.parse(velocity);
    if (vel === 0) {
      this.noteOff(note);
      return;
    }
    if (this.state !== 'ready') {
      throw new Error('NativeAudioEngine is not ready for playback');
    }
    this.api.sendRealtimeCommand({ type: 'noteOn', midi: note, velocity: vel });
  }

  noteOff(midi: number): void {
    const note = MidiNoteSchema.parse(midi);
    if (this.state !== 'ready') {
      return;
    }
    this.api.sendRealtimeCommand({ type: 'noteOff', midi: note });
  }

  setPedal(pedal: PedalType, value: number): void {
    const validatedValue = MidiVelocitySchema.parse(value);
    if (this.state !== 'ready') {
      return;
    }
    this.api.sendRealtimeCommand({ type: 'pedal', pedal, value: validatedValue });
  }

  stopAllNotes(force = false): void {
    if (this.state === 'disposed' || this.state === 'uninitialized') {
      return;
    }
    this.api.sendRealtimeCommand({ type: 'stopAll', force });
  }

  playTestTone(): void {
    if (this.state !== 'ready') {
      throw new Error('NativeAudioEngine is not ready');
    }
    this.api.sendRealtimeCommand({ type: 'playTestTone' });
  }

  getLatencyStats(): AudioLatencyStats {
    if (this.lastTelemetry) {
      return telemetrySnapshotToLatencyStats(this.lastTelemetry);
    }
    return {
      backend: this.backendId,
      sampleRate: this.config.sampleRate,
      baseLatencyMs: 0,
      outputLatencyMs: null,
      totalEstimatedLatencyMs: null,
      playbackStatsSupported: true,
      averageLatencyMs: null,
      minimumLatencyMs: null,
      maximumLatencyMs: null,
      underrunCount: 0,
      totalDurationSec: null,
      exceedsNativeTriggerThreshold: false,
      measuredAt: new Date().toISOString(),
      driverName: null,
      shareMode: this.config.shareMode,
      bufferFrames: this.config.bufferFrames,
      activeVoices: 0,
      cpuLoadPercent: 0,
    };
  }

  async refreshTelemetryAsync(): Promise<AudioLatencyStats> {
    const raw = await this.api.getTelemetry();
    this.lastTelemetry = parseNativeTelemetrySnapshot(raw);
    const stats = this.getLatencyStats();
    this.onTelemetryUpdate?.(stats);
    return stats;
  }

  resetLatencyStats(): void {
    if (this.state === 'disposed' || this.state === 'uninitialized') {
      return;
    }
    this.api.sendRealtimeCommand({ type: 'resetTelemetry' });
    if (this.lastTelemetry) {
      this.lastTelemetry = {
        ...this.lastTelemetry,
        underrunCount: 0,
        measuredAt: new Date().toISOString(),
      };
    }
  }

  dispose(): void {
    if (this.state === 'disposed') {
      return;
    }
    this.stopAllNotes(true);
    if (this.unsubscribeEvents) {
      this.unsubscribeEvents();
      this.unsubscribeEvents = null;
    }
    void this.api.stop().catch((error) => {
      logger.debug('NativeAudioEngine', 'Stop during dispose reported error', error);
    });
    this.activePreset = null;
    this.state = 'disposed';
  }

  private attachEventListener(): void {
    if (this.unsubscribeEvents) {
      return;
    }
    this.unsubscribeEvents = this.api.onRealtimeEvent((event: NativeRealtimeEvent) => {
      if (event.type === 'telemetry') {
        try {
          this.lastTelemetry = parseNativeTelemetrySnapshot(event.snapshot);
          this.onTelemetryUpdate?.(this.getLatencyStats());
        } catch {
          // Ignore malformed telemetry payload
        }
      } else if (event.type === 'error') {
        logger.warn('NativeAudioEngine', `[${event.code}] ${event.message}`);
      }
    });
  }
}
