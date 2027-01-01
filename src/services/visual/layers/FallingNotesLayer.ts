import { Container, Graphics } from 'pixi.js';
import { createKeyboardRangeAdapter } from '../../input/keyboardRangeAdapter';
import type {
  PracticeHandFilter,
  SequencePedalEvent,
} from '../../practice/schemas/noteSequence.schema';
import type { StageMode } from '../../../stores/usePracticeStore';
import type { PianoSceneBridge } from '../pianoSceneBridge';
import type {
  ThemeMode,
  ThemePalette,
  VisualConfig,
} from '../schemas/visualConfig.schema';
import { hexToPixiColor, type StageLayoutMetrics } from '../stageLayout';

const SUSTAIN_ACTIVE_THRESHOLD = 64;

export interface SustainInterval {
  readonly startSec: number;
  readonly endSec: number;
}

/**
 * Převede časovou řadu CC64 sustain událostí na vykreslitelné intervaly stisknutého pedálu.
 */
export function extractSustainIntervals(
  pedalEvents: readonly SequencePedalEvent[] | undefined,
  durationSec: number,
): SustainInterval[] {
  if (!pedalEvents || pedalEvents.length === 0) {
    return [];
  }

  const intervals: SustainInterval[] = [];
  let activeStartSec: number | null = null;

  for (const event of pedalEvents) {
    if (event.pedal !== 'sustain') {
      continue;
    }
    const isDown = event.value >= SUSTAIN_ACTIVE_THRESHOLD;
    if (isDown && activeStartSec === null) {
      activeStartSec = event.timeSec;
    } else if (!isDown && activeStartSec !== null) {
      if (event.timeSec > activeStartSec) {
        intervals.push({ startSec: activeStartSec, endSec: event.timeSec });
      }
      activeStartSec = null;
    }
  }

  if (activeStartSec !== null && durationSec > activeStartSec) {
    intervals.push({ startSec: activeStartSec, endSec: durationSec });
  }

  return intervals;
}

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

    const brandHex = hexToPixiColor(palette.brand);
    const strikeColor =
      bridge.waitTargetNotes.size > 0
        ? hexToPixiColor(palette.wait)
        : brandHex;
    const sustainActive = bridge.pedals.sustain >= SUSTAIN_ACTIVE_THRESHOLD;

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
      this.renderSequenceSustainLane(layout, bridge, visualConfig, brandHex, themeMode);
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

    if (sustainActive) {
      this.guideGraphics
        .rect(0, layout.keyboardTopY - 6, layout.width, 4)
        .fill({ color: brandHex, alpha: themeMode === 'dark' ? 0.35 : 0.28 });
    }

    this.guideGraphics
      .rect(0, layout.keyboardTopY - 2, layout.width, 2)
      .fill({ color: strikeColor, alpha: 0.95 });
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }

  private renderSequenceSustainLane(
    layout: StageLayoutMetrics,
    bridge: PianoSceneBridge,
    visualConfig: VisualConfig,
    brandColor: number,
    themeMode: ThemeMode,
  ): void {
    const sequence = bridge.activeSequence;
    if (!sequence || !sequence.pedalEvents || sequence.pedalEvents.length === 0) {
      return;
    }

    const intervals = extractSustainIntervals(sequence.pedalEvents, sequence.durationSec);
    if (intervals.length === 0) {
      return;
    }

    const speed = visualConfig.fallingNotesSpeedPxPerSec;
    const laneX = 8;
    const laneWidth = 10;

    for (const interval of intervals) {
      const startDeltaSec = interval.startSec - bridge.playbackTimeSec;
      const endDeltaSec = interval.endSec - bridge.playbackTimeSec;
      const yBottom = layout.keyboardTopY - startDeltaSec * speed;
      const yTop = layout.keyboardTopY - endDeltaSec * speed;

      if (yBottom < -20 || yTop > layout.keyboardTopY + 4) {
        continue;
      }

      const isHitting = startDeltaSec <= 0 && endDeltaSec >= 0;
      const clampedTop = Math.max(0, yTop);
      const clampedBottom = Math.min(layout.keyboardTopY, yBottom);
      const height = Math.max(6, clampedBottom - clampedTop);

      // Subtle translucent sustain ribbon in the left gutter of the falling notes stage
      this.guideGraphics
        .roundRect(laneX, clampedTop, laneWidth, height, 4)
        .fill({
          color: brandColor,
          alpha: isHitting
            ? themeMode === 'dark'
              ? 0.58
              : 0.48
            : themeMode === 'dark'
              ? 0.28
              : 0.24,
        });

      // Crisp press-down marker cap at the bottom edge of the sustain interval
      if (yBottom >= 0 && yBottom <= layout.keyboardTopY) {
        this.guideGraphics
          .roundRect(laneX - 2, Math.max(0, yBottom - 4), laneWidth + 4, 4, 2)
          .fill({ color: brandColor, alpha: 0.95 });
      }

      // Subtle lift-up marker cap at the top edge of the sustain interval
      if (yTop >= 0 && yTop <= layout.keyboardTopY) {
        this.guideGraphics
          .roundRect(laneX - 1, yTop, laneWidth + 2, 2.5, 1)
          .fill({ color: brandColor, alpha: 0.72 });
      }
    }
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
