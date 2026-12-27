import { Container, Graphics } from 'pixi.js';
import { createKeyboardRangeAdapter } from '../../input/keyboardRangeAdapter';
import type { PracticeHandFilter } from '../../practice/schemas/noteSequence.schema';
import type { StageMode } from '../../../stores/usePracticeStore';
import type { PianoSceneBridge } from '../pianoSceneBridge';
import type {
  ThemeMode,
  ThemePalette,
  VisualConfig,
} from '../schemas/visualConfig.schema';
import { hexToPixiColor, type StageLayoutMetrics } from '../stageLayout';

export interface FallingNotesRenderParams {
  readonly layout: StageLayoutMetrics;
  readonly bridge: PianoSceneBridge;
  readonly mode: StageMode;
  readonly handFilter: PracticeHandFilter;
  readonly visualConfig: VisualConfig;
  readonly palette: ThemePalette;
  readonly themeMode: ThemeMode;
  readonly nowMs: number;
}

export class FallingNotesLayer {
  readonly container = new Container();
  private readonly guideGraphics = new Graphics();
  private readonly notesGraphics = new Graphics();

  constructor() {
    this.container.addChild(this.guideGraphics);
    this.container.addChild(this.notesGraphics);
  }

  render(params: FallingNotesRenderParams): void {
    const {
      layout,
      bridge,
      mode,
      handFilter,
      visualConfig,
      palette,
      themeMode,
      nowMs,
    } = params;

    this.guideGraphics.clear();
    this.notesGraphics.clear();

    const strikeColor =
      bridge.waitTargetNotes.size > 0
        ? hexToPixiColor(palette.wait)
        : hexToPixiColor(palette.brand);

    if (mode === 'score') {
      this.guideGraphics
        .rect(0, layout.keyboardTopY - 2, layout.width, 2)
        .fill({ color: strikeColor, alpha: 0.95 });
      return;
    }

    const borderHex = hexToPixiColor(palette.border);
    const guideAlpha = themeMode === 'dark' ? 0.45 : 0.65;
    for (const key of layout.geometry.keys) {
      if (!key.isBlack && key.midi % 12 === 0) {
        const lineX = Math.round(key.x) + 0.5;
        this.guideGraphics
          .moveTo(lineX, 0)
          .lineTo(lineX, layout.keyboardTopY)
          .stroke({ width: 1, color: borderHex, alpha: guideAlpha });
      }
    }

    const rhColor = hexToPixiColor(palette.rh);
    const lhColor = hexToPixiColor(palette.lh);

    if (mode === 'free') {
      this.renderFreePlayRisingNotes(layout, bridge, visualConfig, rhColor, lhColor, nowMs);
    } else {
      this.renderSequenceFallingNotes(
        layout,
        bridge,
        handFilter,
        visualConfig,
        rhColor,
        lhColor,
        themeMode,
      );
    }

    this.guideGraphics
      .rect(0, layout.keyboardTopY - 2, layout.width, 2)
      .fill({ color: strikeColor, alpha: 0.95 });
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }

  private renderFreePlayRisingNotes(
    layout: StageLayoutMetrics,
    bridge: PianoSceneBridge,
    visualConfig: VisualConfig,
    rhColor: number,
    lhColor: number,
    nowMs: number,
  ): void {
    bridge.pruneFreePlayNotes(nowMs);
    const speed = visualConfig.fallingNotesSpeedPxPerSec;

    for (const entry of bridge.freePlayLiveNotes) {
      const column = layout.geometry.getNoteColumn(entry.midi);
      if (!column) {
        continue;
      }

      const ageStartSec = (nowMs - entry.startMs) / 1000;
      const ageEndSec = entry.endMs === null ? 0 : (nowMs - entry.endMs) / 1000;
      const yTop = layout.keyboardTopY - ageStartSec * speed;
      const yBottom = layout.keyboardTopY - ageEndSec * speed;

      if (yBottom < -20 || yTop > layout.keyboardTopY + 4) {
        continue;
      }

      const color = entry.midi >= 60 ? rhColor : lhColor;
      const clampedBottom = Math.min(layout.keyboardTopY, yBottom);
      const height = Math.max(8, clampedBottom - yTop);
      const pad = column.isBlack ? 1 : 2;
      const x = column.x + pad;
      const width = Math.max(4, column.width - pad * 2);
      const isHeld = entry.endMs === null;

      if (isHeld && visualConfig.fxStyle !== 'clean') {
        const haloPad = visualConfig.fxStyle === 'rich' ? 4 : 2;
        this.notesGraphics
          .roundRect(x - haloPad, yTop - haloPad, width + haloPad * 2, height + haloPad * 2, 7)
          .fill({ color, alpha: visualConfig.fxStyle === 'rich' ? 0.28 : 0.16 });
      }

      this.notesGraphics
        .roundRect(x, yTop, width, height, 5)
        .fill({ color, alpha: isHeld ? 0.96 : 0.84 });

      this.notesGraphics
        .roundRect(x + 2, yTop + 2, Math.max(2, width - 4), Math.min(5, height * 0.32), 3)
        .fill({ color: 0xffffff, alpha: 0.22 });
    }
  }

  private renderSequenceFallingNotes(
    layout: StageLayoutMetrics,
    bridge: PianoSceneBridge,
    handFilter: PracticeHandFilter,
    visualConfig: VisualConfig,
    rhColor: number,
    lhColor: number,
    themeMode: ThemeMode,
  ): void {
    const sequence = bridge.activeSequence;
    if (!sequence) {
      return;
    }

    const speed = visualConfig.fallingNotesSpeedPxPerSec;
    const rangeAdapter = createKeyboardRangeAdapter(
      visualConfig.keyboardRange,
      visualConfig.outOfRangeStrategy,
    );

    for (const note of sequence.notes) {
      if (handFilter !== 'both' && note.hand !== handFilter) {
        continue;
      }

      const mapped = rangeAdapter.mapNote(note.midi);
      const column = layout.geometry.getNoteColumn(mapped.mappedMidi);
      if (!column) {
        continue;
      }

      const startDeltaSec = note.startSec - bridge.playbackTimeSec;
      const endDeltaSec = note.startSec + note.durationSec - bridge.playbackTimeSec;
      const yBottom = layout.keyboardTopY - startDeltaSec * speed;
      const yTop = layout.keyboardTopY - endDeltaSec * speed;

      if (yBottom < -20 || yTop > layout.keyboardTopY + 4) {
        continue;
      }

      const isHitting = startDeltaSec <= 0 && endDeltaSec >= 0;
      const color = note.hand === 'right' ? rhColor : lhColor;
      const pad = column.isBlack ? 1 : 2;
      const x = column.x + pad;
      const width = Math.max(4, column.width - pad * 2);
      const clampedBottom = Math.min(layout.keyboardTopY, yBottom);
      const height = Math.max(8, clampedBottom - yTop);

      if (isHitting && visualConfig.fxStyle !== 'clean') {
        const haloPad = visualConfig.fxStyle === 'rich' ? 5 : 2.5;
        this.notesGraphics
          .roundRect(x - haloPad, yTop - haloPad, width + haloPad * 2, height + haloPad * 2, 7)
          .fill({ color, alpha: visualConfig.fxStyle === 'rich' ? 0.3 : 0.18 });
      }

      const baseAlpha = isHitting ? 1 : themeMode === 'dark' ? 0.88 : 0.92;
      this.notesGraphics
        .roundRect(x, yTop, width, height, 5)
        .fill({ color, alpha: baseAlpha });

      this.notesGraphics
        .roundRect(x + 2, yTop + 2, Math.max(2, width - 4), Math.min(5, height * 0.32), 3)
        .fill({ color: 0xffffff, alpha: 0.22 });
    }
  }
}
