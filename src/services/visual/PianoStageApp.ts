import { Application, RendererType, type Ticker } from 'pixi.js';
import type { PracticeHandFilter } from '../practice/schemas/noteSequence.schema';
import type { StageMode } from '../../stores/usePracticeStore';
import { logger } from '../../utils/logger';
import { FallingNotesLayer } from './layers/FallingNotesLayer';
import { KeyboardLayer } from './layers/KeyboardLayer';
import { ParticleEffectsLayer } from './layers/ParticleEffectsLayer';
import type { PianoSceneBridge, StageRendererType } from './pianoSceneBridge';
import type {
  ThemeMode,
  ThemePalette,
  VisualConfig,
} from './schemas/visualConfig.schema';
import {
  buildQwertyHintMap,
  computeStageLayout,
  hexToPixiColor,
  type StageLayoutMetrics,
} from './stageLayout';

const STATS_REPORT_INTERVAL_MS = 400;
const POINTER_NOTE_VELOCITY = 100;

export interface PianoStageContainerLike {
  getBoundingClientRect(): { readonly width: number; readonly height: number };
  appendChild(node: Node): Node;
}

const containerLifecycleQueue = new WeakMap<PianoStageContainerLike, Promise<void>>();

function safeDestroyApplication(app: Application): void {
  try {
    app.ticker?.stop();
  } catch {
    // Ticker nemusí být po neúplném init() dostupný
  }

  try {
    app.destroy(
      { removeView: true },
      {
        children: true,
        texture: false,
        textureSource: false,
      },
    );
  } catch (error) {
    logger.warn('PianoStageApp', 'Chyba při uvolňování PixiJS aplikace', error);
  }
}

function isKeyboardOnlyMode(mode: StageMode): boolean {
  return mode === 'score';
}

export interface PianoStageOptions {
  readonly themeMode: ThemeMode;
  readonly palette: ThemePalette;
  readonly visualConfig: VisualConfig;
  readonly mode: StageMode;
  readonly handFilter: PracticeHandFilter;
  readonly qwertyBaseOctave: number;
  readonly qwertyOctaveOffset: number;
}

export interface PianoStageCallbacks {
  onNoteOn(midi: number, velocity: number): void;
  onNoteOff(midi: number): void;
}

export class PianoStageApp {
  private app: Application | null = null;
  private layout: StageLayoutMetrics | null = null;
  private options: PianoStageOptions;
  private readonly bridge: PianoSceneBridge;
  private readonly callbacks: PianoStageCallbacks;

  private fallingLayer: FallingNotesLayer | null = null;
  private particleLayer: ParticleEffectsLayer | null = null;
  private keyboardLayer: KeyboardLayer | null = null;

  private rendererType: StageRendererType = 'unknown';
  private resizeObserver: ResizeObserver | null = null;
  private strikeUnsubscribe: (() => void) | null = null;
  private readonly activePointers = new Map<number, number>();

  private initialized = false;
  private initializing = false;
  private destroyed = false;
  private initPromise: Promise<void> | null = null;
  private statsAccumMs = 0;
  private statsFrames = 0;

  private readonly handleTicker = (ticker: Ticker): void => {
    this.renderFrame(ticker);
  };

  private readonly handlePointerDown = (event: PointerEvent): void => {
    const canvas = this.app?.canvas;
    const layout = this.layout;
    const keyboardLayer = this.keyboardLayer;
    if (!canvas || !layout || !keyboardLayer) {
      return;
    }

    canvas.setPointerCapture?.(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    const midi = keyboardLayer.getMidiAt(event.clientX - rect.left, event.clientY - rect.top, layout);
    if (midi === null) {
      return;
    }

    this.activePointers.set(event.pointerId, midi);
    this.callbacks.onNoteOn(midi, POINTER_NOTE_VELOCITY);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const oldMidi = this.activePointers.get(event.pointerId);
    if (oldMidi === undefined) {
      return;
    }
    const canvas = this.app?.canvas;
    const layout = this.layout;
    const keyboardLayer = this.keyboardLayer;
    if (!canvas || !layout || !keyboardLayer) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const nextMidi = keyboardLayer.getMidiAt(
      event.clientX - rect.left,
      event.clientY - rect.top,
      layout,
    );
    if (nextMidi !== null && nextMidi !== oldMidi) {
      this.callbacks.onNoteOff(oldMidi);
      this.activePointers.set(event.pointerId, nextMidi);
      this.callbacks.onNoteOn(nextMidi, POINTER_NOTE_VELOCITY);
    }
  };

  private readonly handlePointerEnd = (event: PointerEvent): void => {
    const midi = this.activePointers.get(event.pointerId);
    if (midi === undefined) {
      return;
    }
    this.activePointers.delete(event.pointerId);
    this.callbacks.onNoteOff(midi);
  };

  private readonly handlePointerLeave = (): void => {
    this.releaseAllPointers();
  };

  constructor(
    bridge: PianoSceneBridge,
    options: PianoStageOptions,
    callbacks: PianoStageCallbacks,
  ) {
    this.bridge = bridge;
    this.options = options;
    this.callbacks = callbacks;
  }

  async init(container: PianoStageContainerLike): Promise<void> {
    if (this.destroyed || this.initialized || this.initializing) {
      return this.initPromise ?? undefined;
    }

    const previous = containerLifecycleQueue.get(container) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(() => this.performInit(container));

    this.initializing = true;
    this.initPromise = run;
    containerLifecycleQueue.set(
      container,
      run.catch(() => undefined),
    );

    try {
      await run;
    } finally {
      this.initializing = false;
      if (this.initPromise === run) {
        this.initPromise = null;
      }
    }
  }

  private async performInit(container: PianoStageContainerLike): Promise<void> {
    if (this.destroyed || this.initialized) {
      return;
    }

    const rect = container.getBoundingClientRect();
    const minHeight = isKeyboardOnlyMode(this.options.mode) ? 120 : 240;
    const width = Math.max(320, Math.floor(rect.width));
    const height = Math.max(minHeight, Math.floor(rect.height));

    const app = await this.createInitializedApp(width, height);
    if (!app) {
      return;
    }

    if (this.destroyed) {
      safeDestroyApplication(app);
      return;
    }

    this.app = app;
    this.initialized = true;
    this.rendererType =
      app.renderer.type === RendererType.WEBGPU ? 'webgpu' : 'webgl';

    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.style.display = 'block';
    app.canvas.style.touchAction = 'none';
    app.canvas.style.cursor = 'pointer';
    container.appendChild(app.canvas);

    this.fallingLayer = new FallingNotesLayer();
    this.particleLayer = new ParticleEffectsLayer();
    this.keyboardLayer = new KeyboardLayer();

    app.stage.addChild(this.fallingLayer.container);
    app.stage.addChild(this.particleLayer.container);
    app.stage.addChild(this.keyboardLayer.container);

    this.layout = computeStageLayout(
      width,
      height,
      this.options.visualConfig.keyboardRange,
      this.options.visualConfig.octaveOffset,
      isKeyboardOnlyMode(this.options.mode),
    );
    this.rebuildLabels();

    this.strikeUnsubscribe = this.bridge.onNoteStrike((midi) => {
      this.spawnStrikeParticles(midi);
    });

    app.canvas.addEventListener('pointerdown', this.handlePointerDown);
    app.canvas.addEventListener('pointermove', this.handlePointerMove);
    app.canvas.addEventListener('pointerup', this.handlePointerEnd);
    app.canvas.addEventListener('pointercancel', this.handlePointerEnd);
    app.canvas.addEventListener('pointerleave', this.handlePointerLeave);

    if (
      typeof ResizeObserver !== 'undefined' &&
      typeof Element !== 'undefined' &&
      container instanceof Element
    ) {
      this.resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !this.app || this.destroyed) {
          return;
        }
        const nextMinHeight = isKeyboardOnlyMode(this.options.mode) ? 120 : 240;
        const nextWidth = Math.max(320, Math.floor(entry.contentRect.width));
        const nextHeight = Math.max(nextMinHeight, Math.floor(entry.contentRect.height));
        this.resize(nextWidth, nextHeight);
      });
      this.resizeObserver.observe(container);
    }

    this.bridge.setRenderStats({
      rendererType: this.rendererType,
      fps: 0,
      frameTimeMs: 0,
      activeParticles: 0,
    });

    app.ticker.add(this.handleTicker);
    logger.info(
      'PianoStageApp',
      `PixiJS v8 inicializován (renderer: ${this.rendererType}, ${String(width)}×${String(height)})`,
    );
  }

  private async createInitializedApp(
    width: number,
    height: number,
  ): Promise<Application | null> {
    const baseOptions = {
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      backgroundColor: hexToPixiColor(this.options.palette.bg),
      width,
      height,
    };

    const webgpuApp = new Application();
    try {
      await webgpuApp.init({
        ...baseOptions,
        preference: 'webgpu',
      });
      return webgpuApp;
    } catch (error) {
      safeDestroyApplication(webgpuApp);
      if (this.destroyed) {
        return null;
      }
      logger.warn(
        'PianoStageApp',
        'WebGPU inicializace selhala, přepínám na WebGL fallback',
        error,
      );
    }

    const webglApp = new Application();
    await webglApp.init({
      ...baseOptions,
      preference: 'webgl',
    });
    return webglApp;
  }

  updateOptions(next: PianoStageOptions): void {
    const prev = this.options;
    this.options = next;

    if (!this.app || !this.layout || this.destroyed) {
      return;
    }

    if (prev.palette.bg !== next.palette.bg) {
      this.app.renderer.background.color = hexToPixiColor(next.palette.bg);
    }

    const geometryChanged =
      prev.visualConfig.keyboardRange !== next.visualConfig.keyboardRange ||
      prev.visualConfig.octaveOffset !== next.visualConfig.octaveOffset ||
      isKeyboardOnlyMode(prev.mode) !== isKeyboardOnlyMode(next.mode);

    if (geometryChanged) {
      this.layout = computeStageLayout(
        this.layout.width,
        this.layout.height,
        next.visualConfig.keyboardRange,
        next.visualConfig.octaveOffset,
        isKeyboardOnlyMode(next.mode),
      );
    }

    const labelsChanged =
      geometryChanged ||
      prev.themeMode !== next.themeMode ||
      prev.palette.muted !== next.palette.muted ||
      prev.visualConfig.showNoteLabels !== next.visualConfig.showNoteLabels ||
      prev.visualConfig.showQwertyHints !== next.visualConfig.showQwertyHints ||
      prev.qwertyBaseOctave !== next.qwertyBaseOctave ||
      prev.qwertyOctaveOffset !== next.qwertyOctaveOffset;

    if (labelsChanged) {
      this.rebuildLabels();
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    this.releaseAllPointers();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.strikeUnsubscribe) {
      this.strikeUnsubscribe();
      this.strikeUnsubscribe = null;
    }

    const app = this.app;
    const particleLayer = this.particleLayer;
    this.app = null;
    this.fallingLayer = null;
    this.particleLayer = null;
    this.keyboardLayer = null;
    this.layout = null;
    this.initialized = false;

    if (app) {
      try {
        app.ticker?.stop();
        app.ticker?.remove(this.handleTicker);
      } catch {
        // Ticker nemusí být dostupný
      }
      try {
        app.canvas?.removeEventListener('pointerdown', this.handlePointerDown);
        app.canvas?.removeEventListener('pointermove', this.handlePointerMove);
        app.canvas?.removeEventListener('pointerup', this.handlePointerEnd);
        app.canvas?.removeEventListener('pointercancel', this.handlePointerEnd);
        app.canvas?.removeEventListener('pointerleave', this.handlePointerLeave);
      } catch {
        // Canvas nemusí být dostupný
      }

      // Nejdříve zničit renderer/stage bez textureSource: true, aby WebGPU BindGroup nevaroval
      safeDestroyApplication(app);
    }

    // Texturu částic uvolnit až poté, co je renderer zastavený
    if (particleLayer) {
      try {
        particleLayer.destroyTexture();
      } catch (error) {
        logger.warn('PianoStageApp', 'Chyba při uvolňování textury částic', error);
      }
    }
  }

  private resize(width: number, height: number): void {
    if (!this.app) {
      return;
    }
    if (this.layout && this.layout.width === width && this.layout.height === height) {
      return;
    }
    this.app.renderer.resize(width, height);
    this.layout = computeStageLayout(
      width,
      height,
      this.options.visualConfig.keyboardRange,
      this.options.visualConfig.octaveOffset,
      isKeyboardOnlyMode(this.options.mode),
    );
    this.rebuildLabels();
  }

  private rebuildLabels(): void {
    if (!this.keyboardLayer || !this.layout) {
      return;
    }
    const qwertyHints = buildQwertyHintMap(
      this.options.qwertyBaseOctave,
      this.options.qwertyOctaveOffset,
    );
    this.keyboardLayer.rebuildLabels(
      this.layout,
      this.options.visualConfig,
      this.options.palette,
      this.options.themeMode,
      qwertyHints,
    );
  }

  private spawnStrikeParticles(midi: number): void {
    if (!this.layout || !this.particleLayer) {
      return;
    }
    const column = this.layout.geometry.getNoteColumn(midi);
    if (!column) {
      return;
    }
    const colorHex = midi >= 60 ? this.options.palette.rh : this.options.palette.lh;
    this.particleLayer.spawn(
      column.centerX,
      this.layout.keyboardTopY - 2,
      colorHex,
      this.options.visualConfig.fxStyle,
    );
  }

  private renderFrame(ticker: Ticker): void {
    if (
      this.destroyed ||
      !this.layout ||
      !this.fallingLayer ||
      !this.particleLayer ||
      !this.keyboardLayer
    ) {
      return;
    }

    const dtMs = Math.min(50, Math.max(1, ticker.deltaMS));
    const dtSec = dtMs / 1000;
    const nowMs = performance.now();

    this.fallingLayer.render({
      layout: this.layout,
      bridge: this.bridge,
      mode: this.options.mode,
      handFilter: this.options.handFilter,
      visualConfig: this.options.visualConfig,
      palette: this.options.palette,
      themeMode: this.options.themeMode,
      nowMs,
    });

    const activeParticles = this.particleLayer.update(dtSec);

    this.keyboardLayer.render(
      this.layout,
      this.bridge,
      this.options.palette,
      this.options.themeMode,
    );

    this.statsAccumMs += dtMs;
    this.statsFrames += 1;
    if (this.statsAccumMs >= STATS_REPORT_INTERVAL_MS) {
      const avgFrameTimeMs = this.statsAccumMs / this.statsFrames;
      const fps = Math.round(1000 / Math.max(1, avgFrameTimeMs));
      this.bridge.setRenderStats({
        rendererType: this.rendererType,
        fps,
        frameTimeMs: Math.round(avgFrameTimeMs * 10) / 10,
        activeParticles,
      });
      this.statsAccumMs = 0;
      this.statsFrames = 0;
    }
  }

  private releaseAllPointers(): void {
    if (this.activePointers.size === 0) {
      return;
    }
    const midis = Array.from(this.activePointers.values());
    this.activePointers.clear();
    for (const midi of midis) {
      this.callbacks.onNoteOff(midi);
    }
  }
}
