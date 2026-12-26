import type { AudioBackendId, AudioLatencyStats } from './ports/AudioEngine';

export const NATIVE_TRIGGER_PLAYBACK_AVERAGE_MS = 20;
export const NATIVE_TRIGGER_FALLBACK_TOTAL_MS = 15;

export interface AudioPlaybackStatsLike {
  readonly averageLatency?: number;
  readonly minimumLatency?: number;
  readonly maximumLatency?: number;
  readonly underrunCount?: number;
  readonly totalDuration?: number;
}

export interface AudioLatencyContextLike {
  readonly sampleRate: number;
  readonly baseLatency?: number;
  readonly outputLatency?: number;
  readonly playbackStats?: AudioPlaybackStatsLike | null;
  readonly resetPlaybackStats?: () => void;
}

interface ParsedPlaybackStats {
  averageLatencyMs: number;
  minimumLatencyMs: number;
  maximumLatencyMs: number;
  underrunCount: number;
  totalDurationSec: number;
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function secondsToMs(seconds: number | null): number | null {
  return seconds === null ? null : seconds * 1000;
}

function readPlaybackStats(context: AudioLatencyContextLike): ParsedPlaybackStats | null {
  const stats = context.playbackStats;
  if (!stats) {
    return null;
  }

  const averageLatency = finiteNumberOrNull(stats.averageLatency);
  const minimumLatency = finiteNumberOrNull(stats.minimumLatency);
  const maximumLatency = finiteNumberOrNull(stats.maximumLatency);
  const underrunCount = finiteNumberOrNull(stats.underrunCount);
  const totalDuration = finiteNumberOrNull(stats.totalDuration);

  if (
    averageLatency === null ||
    minimumLatency === null ||
    maximumLatency === null ||
    underrunCount === null ||
    totalDuration === null ||
    averageLatency < 0 ||
    minimumLatency < 0 ||
    maximumLatency < 0 ||
    underrunCount < 0 ||
    totalDuration < 0
  ) {
    return null;
  }

  return {
    averageLatencyMs: averageLatency * 1000,
    minimumLatencyMs: minimumLatency * 1000,
    maximumLatencyMs: maximumLatency * 1000,
    underrunCount,
    totalDurationSec: totalDuration,
  };
}

export class LatencyMonitor {
  private readonly context: AudioLatencyContextLike;
  private readonly backend: AudioBackendId;
  private lastStats: AudioLatencyStats | null = null;

  constructor(context: AudioLatencyContextLike, backend: AudioBackendId) {
    this.context = context;
    this.backend = backend;
  }

  getStats(): AudioLatencyStats {
    const now = new Date().toISOString();
    const playback = readPlaybackStats(this.context);
    const playbackStatsSupported = playback !== null;

    const baseLatencyMs = secondsToMs(finiteNumberOrNull(this.context.baseLatency));
    const outputLatencyMs = secondsToMs(finiteNumberOrNull(this.context.outputLatency));
    let totalEstimatedLatencyMs: number | null = null;
    if (baseLatencyMs !== null || outputLatencyMs !== null) {
      totalEstimatedLatencyMs = (baseLatencyMs ?? 0) + (outputLatencyMs ?? 0);
    }

    let exceedsNativeTriggerThreshold: boolean;
    if (playbackStatsSupported) {
      exceedsNativeTriggerThreshold =
        playback.averageLatencyMs > NATIVE_TRIGGER_PLAYBACK_AVERAGE_MS;
    } else {
      exceedsNativeTriggerThreshold =
        totalEstimatedLatencyMs !== null &&
        totalEstimatedLatencyMs > NATIVE_TRIGGER_FALLBACK_TOTAL_MS;
    }

    const stats: AudioLatencyStats = {
      backend: this.backend,
      sampleRate: this.context.sampleRate,
      baseLatencyMs,
      outputLatencyMs,
      totalEstimatedLatencyMs,
      playbackStatsSupported,
      averageLatencyMs: playback ? playback.averageLatencyMs : null,
      minimumLatencyMs: playback ? playback.minimumLatencyMs : null,
      maximumLatencyMs: playback ? playback.maximumLatencyMs : null,
      underrunCount: playback ? playback.underrunCount : null,
      totalDurationSec: playback ? playback.totalDurationSec : null,
      exceedsNativeTriggerThreshold,
      measuredAt: now,
    };

    this.lastStats = stats;
    return { ...stats };
  }

  getLastStats(): AudioLatencyStats | null {
    return this.lastStats ? { ...this.lastStats } : null;
  }

  reset(): void {
    if (typeof this.context.resetPlaybackStats === 'function') {
      this.context.resetPlaybackStats();
    }
    this.lastStats = null;
  }
}
