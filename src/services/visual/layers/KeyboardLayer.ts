import { Container, Graphics, Text } from 'pixi.js';
import type { PianoSceneBridge } from '../pianoSceneBridge';
import type {
  ThemeMode,
  ThemePalette,
  VisualConfig,
} from '../schemas/visualConfig.schema';
import {
  blendPixiColor,
  hexToPixiColor,
  type StageLayoutMetrics,
} from '../stageLayout';

const NOTE_NAMES: readonly string[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

function formatMidiNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[midi % 12] ?? 'C'}${String(octave)}`;
}

export class KeyboardLayer {
  readonly container = new Container();
  private readonly whiteGraphics = new Graphics();
  private readonly blackGraphics = new Graphics();
  private readonly labelsContainer = new Container();
  private readonly noteLabelPool: Text[] = [];
  private readonly hintLabelPool: Text[] = [];

  constructor() {
    this.container.addChild(this.whiteGraphics);
    this.container.addChild(this.blackGraphics);
    this.container.addChild(this.labelsContainer);
  }

  rebuildLabels(
    layout: StageLayoutMetrics,
    visualConfig: VisualConfig,
    palette: ThemePalette,
    themeMode: ThemeMode,
    qwertyHints: ReadonlyMap<number, string>,
  ): void {
    this.container.y = layout.keyboardTopY;

    const labelColor = hexToPixiColor(palette.muted);
    const qwertyColor = themeMode === 'dark' ? 0x5d6475 : 0x6f7685;

    let noteIndex = 0;
    let hintIndex = 0;

    for (const key of layout.geometry.keys) {
      if (key.isBlack) {
        continue;
      }

      if (visualConfig.showNoteLabels && key.midi % 12 === 0 && key.width >= 16) {
        let noteText = this.noteLabelPool[noteIndex];
        if (!noteText) {
          noteText = new Text({
            text: formatMidiNoteName(key.midi),
            style: {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: 12,
              fontWeight: '600',
              fill: labelColor,
            },
          });
          noteText.anchor.set(0.5, 1);
          this.noteLabelPool.push(noteText);
          this.labelsContainer.addChild(noteText);
        } else {
          const nextLabel = formatMidiNoteName(key.midi);
          if (noteText.text !== nextLabel) {
            noteText.text = nextLabel;
          }
          if (noteText.style.fill !== labelColor) {
            noteText.style.fill = labelColor;
          }
        }
        noteText.x = key.centerX;
        noteText.y = key.height - 8;
        noteText.visible = true;
        noteIndex += 1;
      }

      if (visualConfig.showQwertyHints && key.width >= 20) {
        const hint = qwertyHints.get(key.midi);
        if (hint) {
          let hintText = this.hintLabelPool[hintIndex];
          if (!hintText) {
            hintText = new Text({
              text: hint,
              style: {
                fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                fontSize: 12,
                fontWeight: '500',
                fill: qwertyColor,
              },
            });
            hintText.anchor.set(0.5, 1);
            this.hintLabelPool.push(hintText);
            this.labelsContainer.addChild(hintText);
          } else {
            if (hintText.text !== hint) {
              hintText.text = hint;
            }
            if (hintText.style.fill !== qwertyColor) {
              hintText.style.fill = qwertyColor;
            }
          }
          hintText.x = key.centerX;
          hintText.y = key.height - 26;
          hintText.visible = true;
          hintIndex += 1;
        }
      }
    }

    for (let i = noteIndex; i < this.noteLabelPool.length; i += 1) {
      const text = this.noteLabelPool[i];
      if (text) {
        text.visible = false;
      }
    }
    for (let i = hintIndex; i < this.hintLabelPool.length; i += 1) {
      const text = this.hintLabelPool[i];
      if (text) {
        text.visible = false;
      }
    }
  }

  render(
    layout: StageLayoutMetrics,
    bridge: PianoSceneBridge,
    palette: ThemePalette,
    themeMode: ThemeMode,
  ): void {
    this.container.y = layout.keyboardTopY;
    this.whiteGraphics.clear();
    this.blackGraphics.clear();

    const whiteBaseHex = themeMode === 'dark' ? '#efede8' : '#fcfbf8';
    const whiteBase = hexToPixiColor(whiteBaseHex);
    const whiteStroke = themeMode === 'dark' ? 0x23262f : 0xc6bfb2;
    const whiteHint = blendPixiColor(whiteBaseHex, palette.rh, themeMode === 'dark' ? 0.35 : 0.25);

    const blackBaseHex = themeMode === 'dark' ? '#1a1d24' : '#22252d';
    const blackBase = hexToPixiColor(blackBaseHex);
    const blackHint = blendPixiColor(blackBaseHex, palette.rh, 0.55);

    const brandColor = hexToPixiColor(palette.brand);
    const rhColor = hexToPixiColor(palette.rh);
    const lhColor = hexToPixiColor(palette.lh);
    const waitColor = hexToPixiColor(palette.wait);

    for (const key of layout.geometry.keys) {
      if (key.isBlack) {
        continue;
      }

      const userPressed = (bridge.noteVelocities[key.midi] ?? 0) > 0;
      const autoPressed = (bridge.autoActiveNotes[key.midi] ?? 0) > 0;
      const isWait = bridge.waitTargetNotes.has(key.midi);
      const isHint = bridge.highlightedNotes.has(key.midi);

      let fill = whiteBase;
      if (isWait) {
        fill = waitColor;
      } else if (userPressed) {
        fill = brandColor;
      } else if (autoPressed) {
        fill = key.midi >= 60 ? rhColor : lhColor;
      } else if (isHint) {
        fill = whiteHint;
      }

      const pressOffset = userPressed || autoPressed ? 2 : 0;
      this.whiteGraphics
        .rect(key.x + 0.5, pressOffset, Math.max(1, key.width - 1), key.height - pressOffset)
        .fill(fill)
        .stroke({ width: 1, color: whiteStroke });
    }

    for (const key of layout.geometry.keys) {
      if (!key.isBlack) {
        continue;
      }

      const userPressed = (bridge.noteVelocities[key.midi] ?? 0) > 0;
      const autoPressed = (bridge.autoActiveNotes[key.midi] ?? 0) > 0;
      const isWait = bridge.waitTargetNotes.has(key.midi);
      const isHint = bridge.highlightedNotes.has(key.midi);

      let fill = blackBase;
      if (isWait) {
        fill = waitColor;
      } else if (userPressed) {
        fill = brandColor;
      } else if (autoPressed) {
        fill = key.midi >= 60 ? rhColor : lhColor;
      } else if (isHint) {
        fill = blackHint;
      }

      const pressOffset = userPressed || autoPressed ? 2 : 0;
      this.blackGraphics
        .roundRect(key.x, 0, key.width, key.height + pressOffset, 4)
        .fill(fill)
        .stroke({ width: 1, color: 0x000000, alpha: 0.45 });
    }
  }

  getMidiAt(stageX: number, stageY: number, layout: StageLayoutMetrics): number | null {
    if (stageY < layout.keyboardTopY) {
      return null;
    }
    return layout.geometry.getMidiAt(stageX, stageY - layout.keyboardTopY);
  }

  destroy(): void {
    this.noteLabelPool.length = 0;
    this.hintLabelPool.length = 0;
    if (!this.container.destroyed) {
      this.container.destroy({ children: true });
    }
  }
}
