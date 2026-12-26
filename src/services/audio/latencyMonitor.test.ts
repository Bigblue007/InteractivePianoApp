import { describe, expect, it } from 'vitest';
import {
  LatencyMonitor,
  type AudioLatencyContextLike,
  type AudioPlaybackStatsLike,
} from './latencyMonitor';

function createContext(overrides: Partial<AudioLatencyContextLike> = {}): AudioLatencyContextLike {
  return {
    sampleRate: 48000,
    baseLatency: 0.005,
    outputLatency: 0.006,
    ...overrides,
  };
}

function playbackStats(overrides: Partial<AudioPlaybackStatsLike> = {}): AudioPlaybackStatsLike {
  return {
    averageLatency: 0.012,
    minimumLatency: 0.01,
    maximumLatency: 0.015,
    underrunCount: 2,
    totalDuration: 10,
    ...overrides,
  };
}

describe('LatencyMonitor', () => {
  it('reads AudioPlaybackStats when available', () => {
    const monitor = new LatencyMonitor(
      createContext({ playbackStats: playbackStats() }),
      'webaudio-spessasynth',
    );
    const stats = monitor.getStats();

    expect(stats.playbackStatsSupported).toBe(true);
    expect(stats.averageLatencyMs).toBeCloseTo(12);
    expect(stats.minimumLatencyMs).toBeCloseTo(10);
    expect(stats.maximumLatencyMs).toBeCloseTo(15);
    expect(stats.underrunCount).toBe(2);
    expect(stats.totalDurationSec).toBe(10);
    expect(stats.baseLatencyMs).toBeCloseTo(5);
    expect(stats.outputLatencyMs).toBeCloseTo(6);
    expect(stats.totalEstimatedLatencyMs).toBeCloseTo(11);
    expect(stats.exceedsNativeTriggerThreshold).toBe(false);
    expect(stats.sampleRate).toBe(48000);
    expect(stats.backend).toBe('webaudio-spessasynth');
    expect(Number.isNaN(Date.parse(stats.measuredAt))).toBe(false);
  });

  it('sets native trigger when playback average latency exceeds 20 ms', () => {
    const monitor = new LatencyMonitor(
      createContext({
        playbackStats: playbackStats({
          averageLatency: 0.0201,
          maximumLatency: 0.03,
        }),
      }),
      'webaudio-spessasynth',
    );

    expect(monitor.getStats().exceedsNativeTriggerThreshold).toBe(true);
  });

  it('uses baseLatency + outputLatency fallback without playbackStats', () => {
    const monitor = new LatencyMonitor(createContext(), 'webaudio-spessasynth');
    const stats = monitor.getStats();

    expect(stats.playbackStatsSupported).toBe(false);
    expect(stats.averageLatencyMs).toBeNull();
    expect(stats.minimumLatencyMs).toBeNull();
    expect(stats.maximumLatencyMs).toBeNull();
    expect(stats.underrunCount).toBeNull();
    expect(stats.totalDurationSec).toBeNull();
    expect(stats.totalEstimatedLatencyMs).toBeCloseTo(11);
    expect(stats.exceedsNativeTriggerThreshold).toBe(false);
  });

  it('sets native trigger when fallback latency exceeds 15 ms', () => {
    const monitor = new LatencyMonitor(
      createContext({ baseLatency: 0.008, outputLatency: 0.008 }),
      'webaudio-spessasynth',
    );
    expect(monitor.getStats().exceedsNativeTriggerThreshold).toBe(true);
  });

  it('handles missing latency values and invalid playbackStats safely', () => {
    const monitor = new LatencyMonitor(
      createContext({
        baseLatency: undefined,
        outputLatency: undefined,
        playbackStats: playbackStats({ averageLatency: Number.NaN }),
      }),
      'native-napi-rs',
    );
    const stats = monitor.getStats();

    expect(stats.playbackStatsSupported).toBe(false);
    expect(stats.baseLatencyMs).toBeNull();
    expect(stats.outputLatencyMs).toBeNull();
    expect(stats.totalEstimatedLatencyMs).toBeNull();
    expect(stats.exceedsNativeTriggerThreshold).toBe(false);
    expect(stats.backend).toBe('native-napi-rs');
  });

  it('tracks last stats and resets playback statistics', () => {
    let resetCalls = 0;
    const monitor = new LatencyMonitor(
      createContext({
        playbackStats: playbackStats(),
        resetPlaybackStats: () => {
          resetCalls += 1;
        },
      }),
      'webaudio-spessasynth',
    );

    expect(monitor.getLastStats()).toBeNull();
    monitor.getStats();
    expect(monitor.getLastStats()?.playbackStatsSupported).toBe(true);

    monitor.reset();
    expect(resetCalls).toBe(1);
    expect(monitor.getLastStats()).toBeNull();
  });
});
