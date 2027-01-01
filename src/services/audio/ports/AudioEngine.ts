import type { NativeShareMode } from '../schemas/nativeAudio.schema';
import type { DspFxChainConfig, SoundPreset } from '../schemas/soundPreset.schema';

export type AudioBackendId = 'webaudio-spessasynth' | 'native-napi-rs';

export type AudioEngineState =
  | 'uninitialized'
  | 'initializing'
  | 'ready'
  | 'loading-preset'
  | 'error'
  | 'disposed';

export type PedalType = 'sustain' | 'sostenuto' | 'soft';

export interface AudioLatencyStats {
  backend: AudioBackendId;
  sampleRate: number;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  totalEstimatedLatencyMs: number | null;
  playbackStatsSupported: boolean;
  averageLatencyMs: number | null;
  minimumLatencyMs: number | null;
  maximumLatencyMs: number | null;
  underrunCount: number | null;
  totalDurationSec: number | null;
  exceedsNativeTriggerThreshold: boolean;
  measuredAt: string;
  driverName?: string | null;
  shareMode?: NativeShareMode | null;
  bufferFrames?: number | null;
  activeVoices?: number | null;
  cpuLoadPercent?: number | null;
}

export interface SoundBankLoader {
  loadSoundBank(sourceRoot: 'resources' | 'userData', relativePath: string): Promise<ArrayBuffer>;
}

export interface AudioEngine {
  readonly backendId: AudioBackendId;
  getState(): AudioEngineState;
  initialize(): Promise<void>;
  loadPreset(preset: SoundPreset): Promise<void>;
  getActivePreset(): SoundPreset | null;
  updateFx(fx: DspFxChainConfig): void;
  setMasterVolume(volume: number): void;
  noteOn(midi: number, velocity: number, timestampMs?: number): void;
  noteOff(midi: number, timestampMs?: number): void;
  setPedal(pedal: PedalType, value: number): void;
  stopAllNotes(force?: boolean): void;
  getLatencyStats(): AudioLatencyStats;
  resetLatencyStats(): void;
  dispose(): void;
}
