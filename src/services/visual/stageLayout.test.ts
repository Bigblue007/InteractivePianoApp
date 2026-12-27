import { describe, expect, it } from 'vitest';
import {
  blendPixiColor,
  buildQwertyHintMap,
  computeStageLayout,
  hexToPixiColor,
} from './stageLayout';

describe('stageLayout', () => {
  it('converts valid HEX colors and rejects invalid ones', () => {
    expect(hexToPixiColor('#111317')).toBe(0x111317);
    expect(hexToPixiColor('#ffffff')).toBe(0xffffff);
    expect(() => hexToPixiColor('#123')).toThrow(RangeError);
    expect(() => hexToPixiColor('red')).toThrow(RangeError);
  });

  it('blends two HEX colors linearly', () => {
    expect(blendPixiColor('#000000', '#ffffff', 0)).toBe(0x000000);
    expect(blendPixiColor('#000000', '#ffffff', 1)).toBe(0xffffff);
    expect(blendPixiColor('#000000', '#ffffff', 0.5)).toBe(0x808080);
  });

  it('computes layouts for 88/61/49/25 ranges and clamps octave offset', () => {
    const full = computeStageLayout(1280, 720, 88, 0);
    expect(full.startMidi).toBe(21);
    expect(full.endMidi).toBe(108);
    expect(full.geometry.whiteKeyCount).toBe(52);
    expect(full.keyboardTopY + full.keyboardHeight).toBe(720);

    const compact = computeStageLayout(1280, 720, 25, 2);
    expect(compact.endMidi).toBeLessThanOrEqual(108);
    expect(compact.endMidi - compact.startMidi).toBe(24);

    const clampedLow = computeStageLayout(1280, 720, 25, -5);
    expect(clampedLow.startMidi).toBe(21);
    expect(clampedLow.endMidi).toBe(45);
  });

  it('builds QWERTY hint map aligned with base octave and offset', () => {
    const hints = buildQwertyHintMap(4, 0);
    expect(hints.get(60)).toBe('Z');
    expect(hints.get(61)).toBe('S');
    expect(hints.get(72)).toBe('Q');
    expect(hints.get(83)).toBe('U');

    const shifted = buildQwertyHintMap(4, -1);
    expect(shifted.get(48)).toBe('Z');
  });

  it('computes keyboard-only layout filling the dock height', () => {
    const layout = computeStageLayout(1280, 172, 88, 0, true);
    expect(layout.keyboardTopY).toBe(4);
    expect(layout.keyboardHeight).toBe(168);
    expect(layout.keyboardTopY + layout.keyboardHeight).toBe(172);
  });
});
