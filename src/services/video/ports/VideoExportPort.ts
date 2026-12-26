import { z } from 'zod';

export const VIDEO_CODECS: readonly VideoCodec[] = ['h264', 'vp8', 'vp9', 'av1'];

export const VideoResolutionSchema = z.object({
  width: z.number().int().min(16).max(7680),
  height: z.number().int().min(16).max(4320),
});

export const VideoCodecSchema = z.enum(['h264', 'vp8', 'vp9', 'av1']);

export const VideoExportConfigSchema = z.object({
  resolution: VideoResolutionSchema,
  fps: z.number().int().min(24).max(120),
  codec: VideoCodecSchema,
  bitrateBps: z.number().int().min(100_000).max(200_000_000),
});

export type VideoResolution = z.infer<typeof VideoResolutionSchema>;
export type VideoCodec = z.infer<typeof VideoCodecSchema>;
export type VideoExportConfig = z.infer<typeof VideoExportConfigSchema>;

export interface VideoExportCapabilities {
  readonly webCodecsSupported: boolean;
  readonly offscreenCanvasSupported: boolean;
  readonly supportedCodecs: readonly VideoCodec[];
  readonly available: boolean;
}

export interface VideoExportEnvironment {
  hasVideoEncoder(): boolean;
  hasOffscreenCanvas(): boolean;
  isCodecSupported(codec: VideoCodec): Promise<boolean>;
}

export interface VideoExportSession {
  readonly config: VideoExportConfig;
  readonly capabilities: VideoExportCapabilities;
}

export interface VideoExportPort {
  detectCapabilities(): Promise<VideoExportCapabilities>;
  startExport(config: VideoExportConfig): Promise<VideoExportSession>;
  cancelExport(): Promise<void>;
}

const WEBCODECS_CODEC_STRINGS: Readonly<Record<VideoCodec, string>> = {
  h264: 'avc1.640028',
  vp8: 'vp8',
  vp9: 'vp09.00.10.08',
  av1: 'av01.0.08M.08',
};

export function getWebCodecsCodecString(codec: VideoCodec): string {
  return WEBCODECS_CODEC_STRINGS[codec];
}

export function parseVideoExportConfig(input: unknown): VideoExportConfig {
  const result = VideoExportConfigSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná konfigurace exportu videa: ${details}`);
  }
  return result.data;
}

export function createBrowserVideoExportEnvironment(): VideoExportEnvironment {
  return {
    hasVideoEncoder(): boolean {
      return typeof VideoEncoder !== 'undefined';
    },
    hasOffscreenCanvas(): boolean {
      return typeof OffscreenCanvas !== 'undefined';
    },
    async isCodecSupported(codec: VideoCodec): Promise<boolean> {
      if (typeof VideoEncoder === 'undefined') {
        return false;
      }
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec: getWebCodecsCodecString(codec),
          width: 1280,
          height: 720,
          bitrate: 4_000_000,
          framerate: 30,
        });
        return support.supported === true;
      } catch {
        return false;
      }
    },
  };
}

export async function detectVideoExportCapabilities(
  environment: VideoExportEnvironment = createBrowserVideoExportEnvironment(),
): Promise<VideoExportCapabilities> {
  const webCodecsSupported = environment.hasVideoEncoder();
  const offscreenCanvasSupported = environment.hasOffscreenCanvas();

  if (!webCodecsSupported || !offscreenCanvasSupported) {
    return {
      webCodecsSupported,
      offscreenCanvasSupported,
      supportedCodecs: [],
      available: false,
    };
  }

  const codecResults = await Promise.all(
    VIDEO_CODECS.map(async (codec) => ({
      codec,
      supported: await environment.isCodecSupported(codec),
    })),
  );
  const supportedCodecs = codecResults
    .filter((result) => result.supported)
    .map((result) => result.codec);

  return {
    webCodecsSupported,
    offscreenCanvasSupported,
    supportedCodecs,
    available: supportedCodecs.length > 0,
  };
}
