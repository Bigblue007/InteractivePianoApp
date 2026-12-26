import { describe, expect, it } from 'vitest';
import type { VelocityCurve } from './schemas/soundPreset.schema';
import { applyVelocityCurve } from './velocityCurve';

describe('velocityCurve', () => {
  it('maps endpoints for every curve kind', () => {
    const curves: VelocityCurve[] = [
      { kind: 'linear' },
      { kind: 'soft' },
      { kind: 'hard' },
      { kind: 'gamma', exponent: 2 },
    ];

    for (const curve of curves) {
      expect(applyVelocityCurve(0, curve)).toBe(0);
      expect(applyVelocityCurve(127, curve)).toBe(127);
    }
  });

  it('keeps linear curve identity', () => {
    const curve: VelocityCurve = { kind: 'linear' };

    expect(applyVelocityCurve(0, curve)).toBe(0);
    expect(applyVelocityCurve(64, curve)).toBe(64);
    expect(applyVelocityCurve(100, curve)).toBe(100);
    expect(applyVelocityCurve(127, curve)).toBe(127);
  });

  it('makes soft louder and hard quieter in the mid range', () => {
    const linear = applyVelocityCurve(64, { kind: 'linear' });
    const soft = applyVelocityCurve(64, { kind: 'soft' });
    const hard = applyVelocityCurve(64, { kind: 'hard' });

    expect(soft).toBeGreaterThan(linear);
    expect(hard).toBeLessThan(linear);
  });

  it('applies gamma exponent', () => {
    expect(applyVelocityCurve(64, { kind: 'gamma', exponent: 1 })).toBe(64);
    expect(applyVelocityCurve(64, { kind: 'gamma', exponent: 2 })).toBe(32);
    expect(applyVelocityCurve(64, { kind: 'gamma', exponent: 0.5 })).toBe(90);
  });

  it('is monotonic for all curve kinds', () => {
    const curves: VelocityCurve[] = [
      { kind: 'linear' },
      { kind: 'soft' },
      { kind: 'hard' },
      { kind: 'gamma', exponent: 2.5 },
    ];

    for (const curve of curves) {
      let previous = -1;
      for (let velocity = 0; velocity <= 127; velocity += 1) {
        const output = applyVelocityCurve(velocity, curve);
        expect(output).toBeGreaterThanOrEqual(previous);
        previous = output;
      }
    }
  });

  it('fails fast on invalid velocities', () => {
    expect(() => applyVelocityCurve(-1, { kind: 'linear' })).toThrow();
    expect(() => applyVelocityCurve(128, { kind: 'linear' })).toThrow();
    expect(() => applyVelocityCurve(64.5, { kind: 'linear' })).toThrow();
  });
});
