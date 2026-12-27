import { getKeyboardRangeSpec } from '../input/keyboardRangeAdapter';
import { QWERTY_KEY_BINDINGS } from '../input/qwertyMapper';
import {
  buildKeyboardGeometry,
  type KeyboardGeometry,
} from './keyboardGeometry';
import type { KeyboardRangePreset } from './schemas/visualConfig.schema';

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MIN_PIANO_MIDI = 21;
const MAX_PIANO_MIDI = 108;
const MIN_KEYBOARD_HEIGHT_PX = 115;
const MAX_KEYBOARD_HEIGHT_PX = 195;
const KEYBOARD_HEIGHT_RATIO = 0.28;
const MIN_FALLING_AREA_PX = 40;

const CODE_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  KeyZ: 'Z',
  KeyS: 'S',
  KeyX: 'X',
  KeyD: 'D',
  KeyC: 'C',
  KeyV: 'V',
  KeyG: 'G',
  KeyB: 'B',
  KeyH: 'H',
  KeyN: 'N',
  KeyJ: 'J',
  KeyM: 'M',
  KeyQ: 'Q',
  Digit2: '2',
  KeyW: 'W',
  Digit3: '3',
  KeyE: 'E',
  KeyR: 'R',
  Digit5: '5',
  KeyT: 'T',
  Digit6: '6',
  KeyY: 'Y',
  Digit7: '7',
  KeyU: 'U',
};

export interface StageLayoutMetrics {
  readonly width: number;
  readonly height: number;
  readonly keyboardTopY: number;
  readonly keyboardHeight: number;
  readonly startMidi: number;
  readonly endMidi: number;
  readonly geometry: KeyboardGeometry;
}

export function hexToPixiColor(hex: string): number {
  if (!HEX_COLOR_PATTERN.test(hex)) {
    throw new RangeError(`Neplatná HEX barva pro PixiJS: ${hex}`);
  }
  return parseInt(hex.slice(1), 16);
}

export function blendPixiColor(
  baseHex: string,
  targetHex: string,
  ratio: number,
): number {
  const base = hexToPixiColor(baseHex);
  const target = hexToPixiColor(targetHex);
  const t = Math.max(0, Math.min(1, ratio));

  const br = (base >> 16) & 0xff;
  const bg = (base >> 8) & 0xff;
  const bb = base & 0xff;

  const tr = (target >> 16) & 0xff;
  const tg = (target >> 8) & 0xff;
  const tb = target & 0xff;

  const r = Math.round(br + (tr - br) * t);
  const g = Math.round(bg + (tg - bg) * t);
  const b = Math.round(bb + (tb - bb) * t);

  return (r << 16) | (g << 8) | b;
}

export function computeStageLayout(
  width: number,
  height: number,
  keyboardRange: KeyboardRangePreset,
  octaveOffset: number,
  keyboardOnly = false,
): StageLayoutMetrics {
  const safeWidth = Math.max(1, Math.floor(width));
  const safeHeight = keyboardOnly
    ? Math.max(MIN_KEYBOARD_HEIGHT_PX + 4, Math.floor(height))
    : Math.max(MIN_KEYBOARD_HEIGHT_PX + MIN_FALLING_AREA_PX, Math.floor(height));
  const keyboardTopY = keyboardOnly
    ? 4
    : Math.max(
        MIN_FALLING_AREA_PX,
        safeHeight -
          Math.max(
            MIN_KEYBOARD_HEIGHT_PX,
            Math.min(MAX_KEYBOARD_HEIGHT_PX, Math.round(safeHeight * KEYBOARD_HEIGHT_RATIO)),
          ),
      );
  const keyboardHeight = keyboardOnly
    ? Math.max(MIN_KEYBOARD_HEIGHT_PX, safeHeight - keyboardTopY)
    : Math.max(
        MIN_KEYBOARD_HEIGHT_PX,
        Math.min(MAX_KEYBOARD_HEIGHT_PX, Math.round(safeHeight * KEYBOARD_HEIGHT_RATIO)),
      );

  const spec = getKeyboardRangeSpec(keyboardRange);
  const span = spec.endMidi - spec.startMidi;
  let startMidi = spec.startMidi + octaveOffset * 12;
  let endMidi = startMidi + span;

  if (startMidi < MIN_PIANO_MIDI) {
    startMidi = MIN_PIANO_MIDI;
    endMidi = Math.min(MAX_PIANO_MIDI, startMidi + span);
  }
  if (endMidi > MAX_PIANO_MIDI) {
    endMidi = MAX_PIANO_MIDI;
    startMidi = Math.max(MIN_PIANO_MIDI, endMidi - span);
  }

  const geometry = buildKeyboardGeometry({
    startMidi,
    endMidi,
    widthPx: safeWidth,
    heightPx: keyboardHeight,
  });

  return {
    width: safeWidth,
    height: safeHeight,
    keyboardTopY,
    keyboardHeight,
    startMidi,
    endMidi,
    geometry,
  };
}

export function buildQwertyHintMap(
  baseOctave: number,
  octaveOffset: number,
): ReadonlyMap<number, string> {
  const lowMidi = (baseOctave + 1) * 12 + octaveOffset * 12;
  const hints = new Map<number, string>();
  for (const binding of QWERTY_KEY_BINDINGS) {
    const midi = lowMidi + binding.semitoneOffset;
    if (midi >= 0 && midi <= 127) {
      const label = CODE_DISPLAY_LABELS[binding.code] ?? binding.code;
      hints.set(midi, label);
    }
  }
  return hints;
}
