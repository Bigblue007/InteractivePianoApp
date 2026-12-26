import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IR_SEED,
  createImpulseResponseBuffer,
  generateImpulseResponseSamples,
  type AudioBufferLike,
  type ImpulseResponseContext,
} from './impulseResponse';

function computeRms(samples: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const count = end - start;
  for (let i = start; i < end; i += 1) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / count);
}

function computeAvgAbsDiff(samples: Float32Array): number {
  let sum = 0;
  for (let i = 1; i < samples.length; i += 1) {
    sum += Math.abs(samples[i] - samples[i - 1]);
  }
  return sum / (samples.length - 1);
}

function createMockBuffer(
  numberOfChannels: number,
  length: number,
  sampleRate: number,
): AudioBufferLike {
  const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  return {
    sampleRate,
    length,
    numberOfChannels,
    getChannelData(channel: number): Float32Array {
      const data = channels[channel];
      if (!data) {
        throw new RangeError(`Channel ${String(channel)} out of bounds`);
      }
      return data;
    },
  };
}

describe('impulseResponse', () => {
  it('generates deterministic stereo samples for the same seed and parameters', () => {
    const first = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 0.5,
      dampingHz: 6000,
      seed: DEFAULT_IR_SEED,
    });
    const second = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 0.5,
      dampingHz: 6000,
      seed: DEFAULT_IR_SEED,
    });

    expect(first.length).toBe(24000);
    expect(second.left).toEqual(first.left);
    expect(second.right).toEqual(first.right);
  });

  it('decorrelates left and right channels', () => {
    const result = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 0.4,
      dampingHz: 8000,
    });

    let diffCount = 0;
    for (let i = 0; i < result.length; i += 1) {
      if (result.left[i] !== result.right[i]) {
        diffCount += 1;
      }
    }
    expect(diffCount).toBeGreaterThan(result.length * 0.9);
  });

  it('decays exponentially toward the tail', () => {
    const result = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 1.0,
      dampingHz: 8000,
    });

    const earlyRms = computeRms(result.left, 0, 4800);
    const tailRms = computeRms(result.left, 43200, 48000);

    expect(tailRms).toBeLessThan(earlyRms * 0.05);
  });

  it('attenuates high-frequency content when dampingHz is lowered', () => {
    const bright = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 0.4,
      dampingHz: 14000,
    });
    const dark = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 0.4,
      dampingHz: 800,
    });

    expect(computeAvgAbsDiff(dark.left)).toBeLessThan(computeAvgAbsDiff(bright.left));
  });

  it('normalizes peak amplitude to at most 0.5', () => {
    const result = generateImpulseResponseSamples({
      sampleRate: 48000,
      decaySec: 0.6,
      dampingHz: 10000,
    });

    let peak = 0;
    for (let i = 0; i < result.length; i += 1) {
      peak = Math.max(peak, Math.abs(result.left[i]), Math.abs(result.right[i]));
    }
    expect(peak).toBeLessThanOrEqual(0.501);
  });

  it('throws RangeError for invalid parameters', () => {
    expect(() =>
      generateImpulseResponseSamples({ sampleRate: 0, decaySec: 1, dampingHz: 4000 }),
    ).toThrow(RangeError);
    expect(() =>
      generateImpulseResponseSamples({ sampleRate: 48000, decaySec: -0.5, dampingHz: 4000 }),
    ).toThrow(RangeError);
    expect(() =>
      generateImpulseResponseSamples({ sampleRate: 48000, decaySec: 1, dampingHz: Number.NaN }),
    ).toThrow(RangeError);
    expect(() =>
      generateImpulseResponseSamples({
        sampleRate: 48000,
        decaySec: 1,
        dampingHz: 4000,
        seed: Number.POSITIVE_INFINITY,
      }),
    ).toThrow(RangeError);
  });

  it('populates a 2-channel buffer on a mock context', () => {
    const mockContext: ImpulseResponseContext<AudioBufferLike> = {
      sampleRate: 48000,
      createBuffer: (channels, length, sampleRate) =>
        createMockBuffer(channels, length, sampleRate),
    };

    const buffer = createImpulseResponseBuffer(mockContext, {
      decaySec: 0.25,
      dampingHz: 5000,
    });

    expect(buffer.numberOfChannels).toBe(2);
    expect(buffer.sampleRate).toBe(48000);
    expect(buffer.length).toBe(12000);
    expect(buffer.getChannelData(0)).not.toEqual(buffer.getChannelData(1));
  });
});
