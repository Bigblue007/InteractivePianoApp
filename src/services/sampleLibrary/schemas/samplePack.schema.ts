import { z } from 'zod';
import {
  SoundFontRelativePathSchema,
  SoundPresetCategorySchema,
  VelocityCurveSchema,
} from '../../audio/schemas/soundPreset.schema';

export const MAX_SAMPLE_PACK_BYTES = 512 * 1024 * 1024;
export const CURRENT_PRESET_DISCOVERY_VERSION = 2;

export const SamplePackIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,63}$/, {
    message: 'ID balíčku musí obsahovat malá písmena, číslice nebo pomlčky (2–64 znaků)',
  });

export const Sha256HexSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/i, {
    message: 'SHA-256 hash musí být přesně 64 hexadecimálních znaků',
  });

export const SampleLicenseIdSchema = z.enum([
  'MIT',
  'CC-BY-3.0',
  'CC0-1.0',
  'Public-Domain',
  'Local-User',
]);

export const SampleFormatSchema = z.enum(['sf3', 'sf2', 'sfogg', 'dls']);

export const SamplePackSourceSchema = z.enum([
  'bundled',
  'catalog',
  'local-import',
]);

export const SampleFxProfileSchema = z.enum([
  'concert-hall',
  'epiano',
  'organ',
  'guitar',
  'strings',
  'winds',
  'bass',
  'synth',
  'drums',
  'neutral',
]);

export const SamplePresetTemplateSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  category: SoundPresetCategorySchema,
  description: z.string().max(240).optional(),
  bank: z.number().int().min(0).max(16383),
  program: z.number().int().min(0).max(127),
  velocityCurve: VelocityCurveSchema,
  fxProfile: SampleFxProfileSchema,
});

export const ALLOWED_DOWNLOAD_HOSTS: readonly string[] = [
  'ftp.osuosl.org',
  'github.com',
  'objects.githubusercontent.com',
];

export const AllowedHttpsDownloadUrlSchema = z
  .string()
  .url()
  .refine(
    (rawUrl) => {
      try {
        const parsed = new URL(rawUrl);
        return (
          parsed.protocol === 'https:' &&
          ALLOWED_DOWNLOAD_HOSTS.includes(parsed.hostname.toLowerCase())
        );
      } catch {
        return false;
      }
    },
    { message: 'URL pro stažení musí používat https: a whitelistovanou doménu' },
  );

export const SamplePackCatalogEntrySchema = z.object({
  schemaVersion: z.literal(1),
  id: SamplePackIdSchema,
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(320),
  version: z.string().min(1).max(32),
  format: SampleFormatSchema,
  fileName: z
    .string()
    .regex(/^[a-zA-Z0-9._\- ]+\.(sf2|SF2|sf3|SF3|sfogg|dls|DLS)$/),
  sizeBytes: z.number().int().positive().max(MAX_SAMPLE_PACK_BYTES),
  downloadUrl: AllowedHttpsDownloadUrlSchema,
  sha256: Sha256HexSchema,
  licenseId: SampleLicenseIdSchema,
  licenseUrl: z.string().url(),
  attribution: z.string().min(1).max(240),
  presets: z.array(SamplePresetTemplateSchema).min(1),
});

export const InstalledSamplePackSchema = z.object({
  packId: SamplePackIdSchema,
  source: SamplePackSourceSchema,
  sourceRoot: z.enum(['resources', 'userData']).default('userData'),
  name: z.string().min(1).max(100),
  version: z.string().min(1).max(32),
  format: SampleFormatSchema,
  relativePath: SoundFontRelativePathSchema,
  sizeBytes: z.number().int().positive().max(MAX_SAMPLE_PACK_BYTES),
  sha256: Sha256HexSchema,
  licenseId: SampleLicenseIdSchema,
  attribution: z.string().min(1).max(240),
  installedAtIso: z.string().datetime(),
  presetDiscoveryVersion: z.number().int().min(1).optional(),
  presets: z.array(SamplePresetTemplateSchema).min(1),
});

export const SampleManifestSchema = z.object({
  schemaVersion: z.literal(1),
  packs: z.array(InstalledSamplePackSchema),
});

export const DownloadProgressEventSchema = z.object({
  packId: SamplePackIdSchema,
  phase: z.enum([
    'connecting',
    'downloading',
    'verifying',
    'installing',
    'completed',
    'cancelled',
    'error',
  ]),
  receivedBytes: z.number().int().nonnegative(),
  totalBytes: z.number().int().positive().optional(),
  percent: z.number().min(0).max(100),
  errorMessage: z.string().max(500).optional(),
});

export const DownloadPackRequestSchema = z.object({
  packId: SamplePackIdSchema,
});

export type SamplePackId = z.infer<typeof SamplePackIdSchema>;
export type SampleLicenseId = z.infer<typeof SampleLicenseIdSchema>;
export type SampleFormat = z.infer<typeof SampleFormatSchema>;
export type SamplePackSource = z.infer<typeof SamplePackSourceSchema>;
export type SampleFxProfile = z.infer<typeof SampleFxProfileSchema>;
export type SamplePresetTemplate = z.infer<typeof SamplePresetTemplateSchema>;
export type SamplePackCatalogEntry = z.infer<typeof SamplePackCatalogEntrySchema>;
export type InstalledSamplePack = z.infer<typeof InstalledSamplePackSchema>;
export type SampleManifest = z.infer<typeof SampleManifestSchema>;
export type DownloadProgressEvent = z.infer<typeof DownloadProgressEventSchema>;
export type DownloadPackRequest = z.infer<typeof DownloadPackRequestSchema>;
