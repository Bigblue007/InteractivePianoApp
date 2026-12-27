import { z } from 'zod';
import type { SamplesAPI } from '../../preload/types';
import {
  DownloadPackRequestSchema,
  DownloadProgressEventSchema,
  InstalledSamplePackSchema,
  SamplePackIdSchema,
  type DownloadPackRequest,
  type DownloadProgressEvent,
  type InstalledSamplePack,
} from './schemas/samplePack.schema';

export const SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE =
  'Správa zvukových bank vyžaduje desktopové prostředí Harmonia (Electron).';

const InstalledSamplePackListSchema = z.array(InstalledSamplePackSchema);
const NullableInstalledSamplePackSchema = InstalledSamplePackSchema.nullable();

function resolveWindowSamplesApi(): SamplesAPI | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return window.electronAPI?.samples;
}

export class SampleLibraryClient {
  private readonly api: SamplesAPI | undefined;

  constructor(api: SamplesAPI | undefined = resolveWindowSamplesApi()) {
    this.api = api;
  }

  isAvailable(): boolean {
    return this.api !== undefined;
  }

  async listInstalled(): Promise<InstalledSamplePack[]> {
    const api = this.requireApi();
    const result = await api.listInstalled();
    return InstalledSamplePackListSchema.parse(result);
  }

  async downloadPack(request: DownloadPackRequest): Promise<InstalledSamplePack> {
    const api = this.requireApi();
    const validatedRequest = DownloadPackRequestSchema.parse(request);
    const result = await api.downloadPack(validatedRequest);
    return InstalledSamplePackSchema.parse(result);
  }

  async cancelDownload(packId: string): Promise<void> {
    const api = this.requireApi();
    await api.cancelDownload(SamplePackIdSchema.parse(packId));
  }

  async uninstallPack(packId: string): Promise<void> {
    const api = this.requireApi();
    await api.uninstallPack(SamplePackIdSchema.parse(packId));
  }

  async importLocalSoundFont(): Promise<InstalledSamplePack | null> {
    const api = this.requireApi();
    const result = await api.importLocalSoundFont();
    return NullableInstalledSamplePackSchema.parse(result);
  }

  onDownloadProgress(listener: (event: DownloadProgressEvent) => void): () => void {
    if (!this.api) {
      return () => {};
    }
    return this.api.onDownloadProgress((event) => {
      listener(DownloadProgressEventSchema.parse(event));
    });
  }

  private requireApi(): SamplesAPI {
    if (!this.api) {
      throw new Error(SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE);
    }
    return this.api;
  }
}
