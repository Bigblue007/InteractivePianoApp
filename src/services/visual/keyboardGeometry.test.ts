import { describe, expect, it } from 'vitest';
import {
  BLACK_KEY_HEIGHT_RATIO,
  BLACK_KEY_WIDTH_RATIO,
  buildKeyboardGeometry,
  isBlackKey,
} from './keyboardGeometry';

describe('keyboardGeometry', () => {
  it('detects black and white keys deterministically', () => {
    expect(isBlackKey(21)).toBe(false);
    expect(isBlackKey(22)).toBe(true);
    expect(isBlackKey(60)).toBe(false);
    expect(isBlackKey(61)).toBe(true);
    expect(isBlackKey(108)).toBe(false);
    expect(() => isBlackKey(-1)).toThrow(/Neplatné MIDI číslo/);
    expect(() => isBlackKey(128)).toThrow(/Neplatné MIDI číslo/);
    expect(() => isBlackKey(60.5)).toThrow(/Neplatné MIDI číslo/);
  });

  it('lays out all 88 keys with 52 white keys and deterministic dimensions', () => {
    const geometry = buildKeyboardGeometry({
      startMidi: 21,
      endMidi: 108,
      widthPx: 1040,
      heightPx: 140,
    });

    expect(geometry.whiteKeyCount).toBe(52);
    expect(geometry.whiteKeyWidth).toBeCloseTo(20, 10);
    expect(geometry.blackKeyWidth).toBeCloseTo(20 * BLACK_KEY_WIDTH_RATIO, 10);
    expect(geometry.blackKeyHeight).toBeCloseTo(140 * BLACK_KEY_HEIGHT_RATIO, 10);
    expect(geometry.keys).toHaveLength(88);

    const firstKey = geometry.getKey(21);
    expect(firstKey).not.toBeNull();
    expect(firstKey?.isBlack).toBe(false);
    expect(firstKey?.x).toBe(0);
    expect(firstKey?.width).toBeCloseTo(20, 10);
    expect(firstKey?.height).toBe(140);

    const lastKey = geometry.getKey(108);
    expect(lastKey).not.toBeNull();
    expect(lastKey?.x).toBeCloseTo(51 * 20, 10);
    expect(lastKey?.centerX).toBeCloseTo(1040 - 10, 10);

    const cSharp4 = geometry.getKey(61);
    expect(cSharp4).not.toBeNull();
    expect(cSharp4?.isBlack).toBe(true);
    expect(cSharp4?.x).toBeCloseTo(24 * 20 - geometry.blackKeyWidth / 2, 10);
    expect(cSharp4?.height).toBeCloseTo(geometry.blackKeyHeight, 10);

    const repeated = buildKeyboardGeometry({
      startMidi: 21,
      endMidi: 108,
      widthPx: 1040,
      heightPx: 140,
    });
    expect(repeated.keys).toEqual(geometry.keys);
    expect(repeated.getNoteColumns()).toEqual(geometry.getNoteColumns());
  });

  it('supports compact 25/49/61 key ranges', () => {
    const range25 = buildKeyboardGeometry({
      startMidi: 60,
      endMidi: 84,
      widthPx: 750,
      heightPx: 120,
    });
    expect(range25.keys).toHaveLength(25);
    expect(range25.whiteKeyCount).toBe(15);
    expect(range25.whiteKeyWidth).toBeCloseTo(50, 10);

    const range49 = buildKeyboardGeometry({
      startMidi: 36,
      endMidi: 84,
      widthPx: 1160,
      heightPx: 120,
    });
    expect(range49.keys).toHaveLength(49);
    expect(range49.whiteKeyCount).toBe(29);

    const range61 = buildKeyboardGeometry({
      startMidi: 36,
      endMidi: 96,
      widthPx: 1080,
      heightPx: 120,
    });
    expect(range61.keys).toHaveLength(61);
    expect(range61.whiteKeyCount).toBe(36);
  });

  it('hit-tests black keys above white keys and white keys lower down', () => {
    const geometry = buildKeyboardGeometry({
      startMidi: 60,
      endMidi: 72,
      widthPx: 800,
      heightPx: 200,
    });
    const whiteWidth = geometry.whiteKeyWidth;
    const blackHeight = geometry.blackKeyHeight;

    expect(geometry.getMidiAt(10, 10)).toBe(60);
    expect(geometry.getMidiAt(0, 0)).toBe(60);
    expect(geometry.getMidiAt(whiteWidth * 0.5, blackHeight + 1)).toBe(60);

    const cSharp = geometry.getKey(61);
    expect(cSharp).not.toBeNull();
    if (!cSharp) {
      return;
    }
    expect(geometry.getMidiAt(cSharp.centerX, 0)).toBe(61);
    expect(geometry.getMidiAt(cSharp.x + 1, blackHeight - 1)).toBe(61);
    expect(geometry.getMidiAt(cSharp.x + 1, blackHeight + 1)).toBe(60);
    expect(geometry.getKeyAt(cSharp.centerX, 0)?.midi).toBe(61);

    const gSharp = geometry.getKey(68);
    expect(gSharp).not.toBeNull();
    if (gSharp) {
      expect(geometry.getMidiAt(gSharp.centerX, 5)).toBe(68);
      expect(geometry.getMidiAt(gSharp.centerX, blackHeight + 5)).toBe(69);
    }

    expect(geometry.getKeyAt(-1, 10)).toBeNull();
    expect(geometry.getKeyAt(0, -1)).toBeNull();
    expect(geometry.getKeyAt(800, 10)).toBeNull();
    expect(geometry.getKeyAt(10, 200)).toBeNull();
    expect(geometry.getMidiAt(799.9, 199.9)).toBe(72);
    expect(geometry.getMidiAt(Number.NaN, 10)).toBeNull();
  });

  it('provides note columns for falling and rising notes', () => {
    const geometry = buildKeyboardGeometry({
      startMidi: 60,
      endMidi: 72,
      widthPx: 800,
      heightPx: 200,
    });

    const c4Column = geometry.getNoteColumn(60);
    const cSharpColumn = geometry.getNoteColumn(61);
    expect(c4Column).not.toBeNull();
    expect(cSharpColumn).not.toBeNull();
    if (!c4Column || !cSharpColumn) {
      return;
    }

    expect(c4Column.isBlack).toBe(false);
    expect(c4Column.width).toBeCloseTo(geometry.whiteKeyWidth, 10);
    expect(c4Column.x).toBeCloseTo(0, 10);
    expect(cSharpColumn.isBlack).toBe(true);
    expect(cSharpColumn.width).toBeCloseTo(geometry.blackKeyWidth, 10);
    expect(cSharpColumn.centerX).toBeCloseTo(geometry.getKey(61)?.centerX ?? -1, 10);
    expect(geometry.getNoteColumn(59)).toBeNull();
    expect(geometry.getNoteColumn(73)).toBeNull();
    expect(geometry.getNoteColumns()).toHaveLength(13);
  });

  it('rejects invalid geometry configurations fail-fast', () => {
    expect(() =>
      buildKeyboardGeometry({ startMidi: 60, endMidi: 59, widthPx: 800, heightPx: 200 }),
    ).toThrow(/Neplatný MIDI rozsah/);
    expect(() =>
      buildKeyboardGeometry({ startMidi: -1, endMidi: 60, widthPx: 800, heightPx: 200 }),
    ).toThrow(/Neplatný MIDI rozsah/);
    expect(() =>
      buildKeyboardGeometry({ startMidi: 60, endMidi: 128, widthPx: 800, heightPx: 200 }),
    ).toThrow(/Neplatný MIDI rozsah/);
    expect(() =>
      buildKeyboardGeometry({ startMidi: 60, endMidi: 61, widthPx: 0, heightPx: 200 }),
    ).toThrow(/Neplatná šířka/);
    expect(() =>
      buildKeyboardGeometry({ startMidi: 60, endMidi: 61, widthPx: 800, heightPx: -1 }),
    ).toThrow(/Neplatná výška/);
    expect(() =>
      buildKeyboardGeometry({ startMidi: 61, endMidi: 61, widthPx: 800, heightPx: 200 }),
    ).toThrow(/neobsahuje žádnou bílou klávesu/);
    expect(() =>
      buildKeyboardGeometry({ startMidi: 60.5, endMidi: 72, widthPx: 800, heightPx: 200 }),
    ).toThrow(/musí být celá čísla/);
  });
});
