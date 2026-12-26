export const BLACK_KEY_WIDTH_RATIO = 0.62;
export const BLACK_KEY_HEIGHT_RATIO = 0.63;

const BLACK_PITCH_CLASSES: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);

export interface KeyboardGeometryConfig {
  readonly startMidi: number;
  readonly endMidi: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface KeyboardKeyLayout {
  readonly midi: number;
  readonly isBlack: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly whiteIndex: number | null;
}

export interface NoteColumn {
  readonly midi: number;
  readonly isBlack: boolean;
  readonly x: number;
  readonly width: number;
  readonly centerX: number;
}

export interface KeyboardGeometry {
  readonly config: KeyboardGeometryConfig;
  readonly whiteKeyCount: number;
  readonly whiteKeyWidth: number;
  readonly blackKeyWidth: number;
  readonly blackKeyHeight: number;
  readonly keys: readonly KeyboardKeyLayout[];
  getKey(midi: number): KeyboardKeyLayout | null;
  getKeyAt(x: number, y: number): KeyboardKeyLayout | null;
  getMidiAt(x: number, y: number): number | null;
  getNoteColumn(midi: number): NoteColumn | null;
  getNoteColumns(): readonly NoteColumn[];
}

export function isBlackKey(midi: number): boolean {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
    throw new RangeError(`Neplatné MIDI číslo klávesy: ${midi}`);
  }
  return BLACK_PITCH_CLASSES.has(midi % 12);
}

function validateGeometryConfig(config: KeyboardGeometryConfig): void {
  if (!Number.isInteger(config.startMidi) || !Number.isInteger(config.endMidi)) {
    throw new RangeError('MIDI rozsah klaviatury musí být celá čísla');
  }
  if (config.startMidi < 0 || config.endMidi > 127 || config.startMidi > config.endMidi) {
    throw new RangeError(
      `Neplatný MIDI rozsah klaviatury: ${config.startMidi}..${config.endMidi}`,
    );
  }
  if (!Number.isFinite(config.widthPx) || config.widthPx <= 0) {
    throw new RangeError(`Neplatná šířka klaviatury: ${config.widthPx}`);
  }
  if (!Number.isFinite(config.heightPx) || config.heightPx <= 0) {
    throw new RangeError(`Neplatná výška klaviatury: ${config.heightPx}`);
  }
  let hasWhiteKey = false;
  for (let midi = config.startMidi; midi <= config.endMidi; midi += 1) {
    if (!isBlackKey(midi)) {
      hasWhiteKey = true;
      break;
    }
  }
  if (!hasWhiteKey) {
    throw new RangeError(
      `MIDI rozsah ${config.startMidi}..${config.endMidi} neobsahuje žádnou bílou klávesu`,
    );
  }
}

export function buildKeyboardGeometry(config: KeyboardGeometryConfig): KeyboardGeometry {
  validateGeometryConfig(config);

  const whiteMidis: number[] = [];
  for (let midi = config.startMidi; midi <= config.endMidi; midi += 1) {
    if (!isBlackKey(midi)) {
      whiteMidis.push(midi);
    }
  }

  const whiteKeyCount = whiteMidis.length;
  const whiteKeyWidth = config.widthPx / whiteKeyCount;
  const blackKeyWidth = whiteKeyWidth * BLACK_KEY_WIDTH_RATIO;
  const blackKeyHeight = config.heightPx * BLACK_KEY_HEIGHT_RATIO;

  const keys: KeyboardKeyLayout[] = [];
  const keyByMidi = new Map<number, KeyboardKeyLayout>();
  let whiteIndex = 0;
  let lastWhiteIndex = -1;

  for (let midi = config.startMidi; midi <= config.endMidi; midi += 1) {
    if (isBlackKey(midi)) {
      const boundaryX = lastWhiteIndex >= 0 ? (lastWhiteIndex + 1) * whiteKeyWidth : 0;
      const unclampedX = boundaryX - blackKeyWidth / 2;
      const x = Math.min(Math.max(unclampedX, 0), config.widthPx - blackKeyWidth);
      const layout: KeyboardKeyLayout = {
        midi,
        isBlack: true,
        x,
        y: 0,
        width: blackKeyWidth,
        height: blackKeyHeight,
        centerX: x + blackKeyWidth / 2,
        whiteIndex: null,
      };
      keys.push(layout);
      keyByMidi.set(midi, layout);
    } else {
      const x = whiteIndex * whiteKeyWidth;
      const layout: KeyboardKeyLayout = {
        midi,
        isBlack: false,
        x,
        y: 0,
        width: whiteKeyWidth,
        height: config.heightPx,
        centerX: x + whiteKeyWidth / 2,
        whiteIndex,
      };
      keys.push(layout);
      keyByMidi.set(midi, layout);
      lastWhiteIndex = whiteIndex;
      whiteIndex += 1;
    }
  }

  const columns: readonly NoteColumn[] = keys.map((key) => ({
    midi: key.midi,
    isBlack: key.isBlack,
    x: key.x,
    width: key.width,
    centerX: key.centerX,
  }));
  const columnByMidi = new Map<number, NoteColumn>(
    columns.map((column) => [column.midi, column]),
  );

  const whiteKeysInOrder = whiteMidis.map((midi) => {
    const key = keyByMidi.get(midi);
    if (!key) {
      throw new Error(`Chybějící geometrie bílé klávesy MIDI ${midi}`);
    }
    return key;
  });

  const isInsideBounds = (x: number, y: number): boolean =>
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= 0 &&
    x < config.widthPx &&
    y >= 0 &&
    y < config.heightPx;

  const getKeyAt = (x: number, y: number): KeyboardKeyLayout | null => {
    if (!isInsideBounds(x, y)) {
      return null;
    }
    if (y < blackKeyHeight) {
      for (const key of keys) {
        if (key.isBlack && x >= key.x && x < key.x + key.width) {
          return key;
        }
      }
    }
    const whiteIndexAtX = Math.min(Math.floor(x / whiteKeyWidth), whiteKeysInOrder.length - 1);
    return whiteKeysInOrder[whiteIndexAtX];
  };

  return {
    config,
    whiteKeyCount,
    whiteKeyWidth,
    blackKeyWidth,
    blackKeyHeight,
    keys,
    getKey: (midi) => keyByMidi.get(midi) ?? null,
    getKeyAt,
    getMidiAt: (x, y) => getKeyAt(x, y)?.midi ?? null,
    getNoteColumn: (midi) => columnByMidi.get(midi) ?? null,
    getNoteColumns: () => columns,
  };
}
