import { describe, expect, it } from 'vitest';
import {
  VIDEO_CODECS,
  VideoExportConfigSchema,
  createBrowserVideoExportEnvironment,
  detectVideoExportCapabilities,
  getWebCodecsCodecString,
  parseVideoExportConfig,
  type VideoExportEnvironment,
} from './VideoExportPort';

const validConfig = {
  resolution: { width: 1920, height: 1080 },
  fps: 60,
  codec: 'vp9',
  bitrateBps: 12_000_000,
};

describe('VideoExportPort — konfigurace', () => {
  it('parses a valid video export config', () => {
    const config = parseVideoExportConfig(validConfig);

    expect(config.resolution).toEqual({ width: 1920, height: 1080 });
    expect(config.fps).toBe(60);
    expect(config.codec).toBe('vp9');
    expect(config.bitrateBps).toBe(12_000_000);
  });

  it('accepts all supported codecs and codec strings', () => {
    for (const codec of VIDEO_CODECS) {
      expect(parseVideoExportConfig({ ...validConfig, codec }).codec).toBe(codec);
      expect(getWebCodecsCodecString(codec).length).toBeGreaterThan(0);
    }
    expect(VIDEO_CODECS).toEqual(['h264', 'vp8', 'vp9', 'av1']);
  });

  it('rejects invalid configs with a descriptive error', () => {
    expect(() =>
      parseVideoExportConfig({ ...validConfig, resolution: { width: 0, height: 1080 } }),
    ).toThrow(/Neplatná konfigurace exportu videa: resolution\.width:/);
    expect(() =>
      parseVideoExportConfig({ ...validConfig, resolution: { width: 1920, height: 5000 } }),
    ).toThrow(/Neplatná konfigurace exportu videa: resolution\.height:/);
    expect(() => parseVideoExportConfig({ ...validConfig, fps: 23 })).toThrow(
      /Neplatná konfigurace exportu videa: fps:/,
    );
    expect(() => parseVideoExportConfig({ ...validConfig, fps: 121 })).toThrow(
      /Neplatná konfigurace exportu videa: fps:/,
    );
    expect(() => parseVideoExportConfig({ ...validConfig, fps: 59.94 })).toThrow(
      /Neplatná konfigurace exportu videa: fps:/,
    );
    expect(() => parseVideoExportConfig({ ...validConfig, codec: 'mpeg2' })).toThrow(
      /Neplatná konfigurace exportu videa: codec:/,
    );
    expect(() => parseVideoExportConfig({ ...validConfig, bitrateBps: 50_000 })).toThrow(
      /Neplatná konfigurace exportu videa: bitrateBps:/,
    );
    expect(() => parseVideoExportConfig({ ...validConfig, bitrateBps: 500_000_000 })).toThrow(
      /Neplatná konfigurace exportu videa: bitrateBps:/,
    );
    expect(() => parseVideoExportConfig(null)).toThrow(/Neplatná konfigurace exportu videa:/);
    expect(
      VideoExportConfigSchema.safeParse({ ...validConfig, codec: undefined }).success,
    ).toBe(false);
  });
});

describe('VideoExportPort — detekce schopností', () => {
  const unsupportedEnvironment: VideoExportEnvironment = {
    hasVideoEncoder: () => false,
    hasOffscreenCanvas: () => false,
    isCodecSupported: async () => true,
  };

  it('falls back gracefully when WebCodecs or OffscreenCanvas is unavailable', async () => {
    const noWebCodecs = await detectVideoExportCapabilities(unsupportedEnvironment);
    expect(noWebCodecs).toEqual({
      webCodecsSupported: false,
      offscreenCanvasSupported: false,
      supportedCodecs: [],
      available: false,
    });

    const noOffscreenCanvas = await detectVideoExportCapabilities({
      hasVideoEncoder: () => true,
      hasOffscreenCanvas: () => false,
      isCodecSupported: async () => true,
    });
    expect(noOffscreenCanvas).toEqual({
      webCodecsSupported: true,
      offscreenCanvasSupported: false,
      supportedCodecs: [],
      available: false,
    });
  });

  it('reports no support when no codec is supported', async () => {
    const capabilities = await detectVideoExportCapabilities({
      hasVideoEncoder: () => true,
      hasOffscreenCanvas: () => true,
      isCodecSupported: async () => false,
    });
    expect(capabilities).toEqual({
      webCodecsSupported: true,
      offscreenCanvasSupported: true,
      supportedCodecs: [],
      available: false,
    });
  });

  it('filters codecs by isCodecSupported results', async () => {
    const queriedCodecs: string[] = [];
    const capabilities = await detectVideoExportCapabilities({
      hasVideoEncoder: () => true,
      hasOffscreenCanvas: () => true,
      isCodecSupported: async (codec) => {
        queriedCodecs.push(codec);
        return codec === 'vp8' || codec === 'av1';
      },
    });

    expect(capabilities).toEqual({
      webCodecsSupported: true,
      offscreenCanvasSupported: true,
      supportedCodecs: ['vp8', 'av1'],
      available: true,
    });
    expect(queriedCodecs).toEqual([...VIDEO_CODECS]);
  });

  it('returns an unsupported fallback in the Node test environment', async () => {
    const capabilities = await detectVideoExportCapabilities();
    expect(typeof capabilities.webCodecsSupported).toBe('boolean');
    expect(typeof capabilities.offscreenCanvasSupported).toBe('boolean');
    expect(capabilities.available).toBe(
      capabilities.webCodecsSupported &&
        capabilities.offscreenCanvasSupported &&
        capabilities.supportedCodecs.length > 0,
    );
    expect(createBrowserVideoExportEnvironment().hasVideoEncoder()).toBe(
      typeof VideoEncoder !== 'undefined',
    );
  });
});
