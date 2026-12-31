import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyboardLayer } from './layers/KeyboardLayer';
import { createPianoSceneBridge } from './pianoSceneBridge';
import { PianoStageApp, type PianoStageContainerLike, type PianoStageOptions } from './PianoStageApp';
import {
  DEFAULT_THEME_PREFERENCES,
  DEFAULT_VISUAL_CONFIG,
} from './schemas/visualConfig.schema';
import { computeStageLayout } from './stageLayout';

interface InitCallRecord {
  preference: string;
  destroyCalledWith?: { removeView?: boolean; childOptions?: { texture?: boolean; textureSource?: boolean } };
}

const mockState = vi.hoisted(() => ({
  events: [] as string[],
  initCalls: [] as InitCallRecord[],
  textInstances: [] as { text: string; visible: boolean; destroyed: boolean }[],
  nextInitImpl: null as
    | ((options: { preference?: string }) => Promise<void>)
    | null,
  nextDestroyImpl: null as
    | ((
        rendererDestroyOptions?: unknown,
        options?: unknown,
      ) => void)
    | null,
  rendererType: 2, // RendererType.WEBGPU
}));

vi.mock('pixi.js', () => {
  class MockContainer {
    children: MockContainer[] = [];
    y = 0;
    x = 0;
    visible = true;
    destroyed = false;
    addChild(child: MockContainer): MockContainer {
      this.children.push(child);
      return child;
    }
    removeChildren(): MockContainer[] {
      const removed = [...this.children];
      this.children = [];
      return removed;
    }
    destroy(): void {
      this.destroyed = true;
    }
  }

  class MockGraphics extends MockContainer {
    clear(): this {
      return this;
    }
    rect(): this {
      return this;
    }
    roundRect(): this {
      return this;
    }
    moveTo(): this {
      return this;
    }
    lineTo(): this {
      return this;
    }
    fill(): this {
      return this;
    }
    stroke(): this {
      return this;
    }
  }

  class MockText extends MockContainer {
    text: string;
    style: { fill?: number };
    anchor = { set: (): void => undefined };
    constructor(opts: { text: string; style?: { fill?: number } }) {
      super();
      this.text = opts.text;
      this.style = { fill: opts.style?.fill };
      mockState.textInstances.push(this);
    }
  }

  class MockParticle {
    x = 0;
    y = 0;
    scaleX = 1;
    scaleY = 1;
    alpha = 0;
    tint = 0xffffff;
  }

  class MockParticleContainer extends MockContainer {
    particles: MockParticle[] = [];
    addParticle(p: MockParticle): void {
      this.particles.push(p);
    }
  }

  class MockTexture {
    destroyed = false;
    static from(): MockTexture {
      return new MockTexture();
    }
    destroy(): void {
      this.destroyed = true;
      mockState.events.push('particle-texture-destroy');
    }
  }

  class MockApplication {
    stage = new MockContainer();
    canvas = {
      style: {} as Record<string, string>,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 400 }),
      setPointerCapture: vi.fn(),
    };
    renderer = {
      type: mockState.rendererType,
      background: { color: 0 },
      resize: vi.fn(),
    };
    ticker = {
      add: vi.fn(),
      remove: vi.fn(),
      stop: vi.fn(),
    };
    async init(options: { preference?: string }): Promise<void> {
      const record: InitCallRecord = { preference: options.preference ?? 'unknown' };
      mockState.initCalls.push(record);
      mockState.events.push(`init:${record.preference}`);
      if (mockState.nextInitImpl) {
        await mockState.nextInitImpl(options);
      }
    }
    destroy(
      rendererDestroyOptions?: { removeView?: boolean },
      options?: { children?: boolean; texture?: boolean; textureSource?: boolean },
    ): void {
      const last = mockState.initCalls[mockState.initCalls.length - 1];
      if (last) {
        last.destroyCalledWith = {
          removeView: rendererDestroyOptions?.removeView,
          childOptions: { texture: options?.texture, textureSource: options?.textureSource },
        };
      }
      mockState.events.push(
        `app-destroy:${String(options?.texture)}:${String(options?.textureSource)}`,
      );
      if (mockState.nextDestroyImpl) {
        mockState.nextDestroyImpl(rendererDestroyOptions, options);
      }
    }
  }

  return {
    Application: MockApplication,
    Container: MockContainer,
    Graphics: MockGraphics,
    Text: MockText,
    Particle: MockParticle,
    ParticleContainer: MockParticleContainer,
    Texture: MockTexture,
    RendererType: { WEBGL: 1, WEBGPU: 2 },
  };
});

function createOptions(): PianoStageOptions {
  return {
    themeMode: 'dark',
    palette: DEFAULT_THEME_PREFERENCES.palettes.dark,
    visualConfig: { ...DEFAULT_VISUAL_CONFIG },
    mode: 'free',
    handFilter: 'both',
    qwertyBaseOctave: 4,
    qwertyOctaveOffset: 0,
  };
}

function createFakeContainer(): PianoStageContainerLike {
  return {
    getBoundingClientRect: () => ({ width: 800, height: 400 }),
    appendChild: vi.fn((node: Node) => node),
  };
}

describe('PianoStageApp lifecycle & BindGroup safety', () => {
  beforeEach(() => {
    mockState.events = [];
    mockState.initCalls = [];
    mockState.textInstances = [];
    mockState.nextInitImpl = null;
    mockState.nextDestroyImpl = null;
    mockState.rendererType = 2;
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 32,
        height: 32,
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop: vi.fn() }),
          fillRect: vi.fn(),
        }),
      }),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('destroys app before particle texture and omits textureSource: true', async () => {
    const stage = new PianoStageApp(createPianoSceneBridge(), createOptions(), {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
    });
    await stage.init(createFakeContainer());
    stage.destroy();

    expect(mockState.events).toContain('app-destroy:false:false');
    expect(mockState.events).toContain('particle-texture-destroy');
    expect(mockState.events.indexOf('app-destroy:false:false')).toBeLessThan(
      mockState.events.indexOf('particle-texture-destroy'),
    );
  });

  it('falls back to WebGL when WebGPU init fails', async () => {
    let firstAttempt = true;
    mockState.nextInitImpl = async (options) => {
      if (firstAttempt && options.preference === 'webgpu') {
        firstAttempt = false;
        throw new Error('WebGPU device unavailable');
      }
    };

    const stage = new PianoStageApp(createPianoSceneBridge(), createOptions(), {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
    });
    await stage.init(createFakeContainer());
    stage.destroy();

    expect(mockState.initCalls.map((call) => call.preference)).toEqual(['webgpu', 'webgl']);
  });

  it('handles app.destroy throwing internally without uncaught errors', async () => {
    mockState.nextDestroyImpl = () => {
      throw new TypeError("Cannot read properties of null (reading 'clear')");
    };

    const stage = new PianoStageApp(createPianoSceneBridge(), createOptions(), {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
    });
    await stage.init(createFakeContainer());

    expect(() => stage.destroy()).not.toThrow();
    expect(mockState.events).toContain('particle-texture-destroy');
  });

  it('serializes StrictMode mount/unmount/remount on the same container', async () => {
    const container = createFakeContainer();
    const releaseHolder: { fn: (() => void) | null } = { fn: null };
    let firstInitStarted!: () => void;
    const firstInitStartedPromise = new Promise<void>((resolve) => {
      firstInitStarted = resolve;
    });
    let initCount = 0;

    mockState.nextInitImpl = async () => {
      initCount += 1;
      if (initCount === 1) {
        await new Promise<void>((resolve) => {
          releaseHolder.fn = resolve;
          firstInitStarted();
        });
      }
    };

    const firstStage = new PianoStageApp(createPianoSceneBridge(), createOptions(), {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
    });
    const firstInitPromise = firstStage.init(container);
    await firstInitStartedPromise;
    firstStage.destroy();

    const secondStage = new PianoStageApp(createPianoSceneBridge(), createOptions(), {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
    });
    const secondInitPromise = secondStage.init(container);

    releaseHolder.fn?.();
    await Promise.all([firstInitPromise, secondInitPromise]);

    expect(mockState.events.slice(0, 3)).toEqual([
      'init:webgpu',
      'app-destroy:false:false',
      'init:webgpu',
    ]);
    secondStage.destroy();
  });

  it('reuses pooled Text instances in KeyboardLayer.rebuildLabels', () => {
    const layer = new KeyboardLayer();
    const layout = computeStageLayout(
      1400,
      400,
      DEFAULT_VISUAL_CONFIG.keyboardRange,
      DEFAULT_VISUAL_CONFIG.octaveOffset,
      false,
    );
    const hints = new Map<number, string>([[60, 'A'], [62, 'S']]);

    layer.rebuildLabels(
      layout,
      DEFAULT_VISUAL_CONFIG,
      DEFAULT_THEME_PREFERENCES.palettes.dark,
      'dark',
      hints,
    );
    const createdAfterFirst = mockState.textInstances.length;
    expect(createdAfterFirst).toBeGreaterThan(0);

    layer.rebuildLabels(
      layout,
      DEFAULT_VISUAL_CONFIG,
      DEFAULT_THEME_PREFERENCES.palettes.light,
      'light',
      hints,
    );
    expect(mockState.textInstances.length).toBe(createdAfterFirst);
    expect(mockState.textInstances.every((instance) => !instance.destroyed)).toBe(true);
  });
});
