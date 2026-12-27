import type { SampleFormat } from './schemas/samplePack.schema';

export const SOUND_FONT_HEADER_BYTES = 12;

export type SoundFontContainerFormat = 'sfbk' | 'dls';

export interface SoundFontHeaderInfo {
  container: SoundFontContainerFormat;
  riffFormType: 'sfbk' | 'DLS ';
  declaredRiffSize: number;
}

export class SoundFontHeaderValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SoundFontHeaderValidationError';
  }
}

const CONTAINER_BY_FORMAT: Record<SampleFormat, SoundFontContainerFormat> = {
  sf2: 'sfbk',
  sf3: 'sfbk',
  sfogg: 'sfbk',
  dls: 'dls',
};

const RIFF_FORM_TYPE_BY_CONTAINER: Record<SoundFontContainerFormat, 'sfbk' | 'DLS '> = {
  sfbk: 'sfbk',
  dls: 'DLS ',
};

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let text = '';
  for (let index = offset; index < offset + length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function parseHeader(bytes: Uint8Array): SoundFontHeaderInfo {
  if (bytes.byteLength < SOUND_FONT_HEADER_BYTES) {
    throw new SoundFontHeaderValidationError(
      `Soubor je příliš krátký na validní RIFF hlavičku (${bytes.byteLength} B, minimum je ${SOUND_FONT_HEADER_BYTES} B)`,
    );
  }

  const riffMagic = readAscii(bytes, 0, 4);
  if (riffMagic !== 'RIFF') {
    throw new SoundFontHeaderValidationError(
      'Soubor nemá platnou RIFF hlavičku (očekáváno "RIFF/sfbk" nebo "RIFF/DLS ")',
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredRiffSize = view.getUint32(4, true);
  if (declaredRiffSize < 4) {
    throw new SoundFontHeaderValidationError(
      `Neplatná deklarovaná velikost RIFF kontejneru: ${declaredRiffSize} B`,
    );
  }

  const riffFormType = readAscii(bytes, 8, 4);
  if (riffFormType === RIFF_FORM_TYPE_BY_CONTAINER.sfbk) {
    return { container: 'sfbk', riffFormType, declaredRiffSize };
  }
  if (riffFormType === RIFF_FORM_TYPE_BY_CONTAINER.dls) {
    return { container: 'dls', riffFormType, declaredRiffSize };
  }

  throw new SoundFontHeaderValidationError(
    `Nepodporovaný RIFF form typ "${riffFormType}" (očekáváno "sfbk" nebo "DLS ")`,
  );
}

export function expectedSoundFontContainer(format: SampleFormat): SoundFontContainerFormat {
  return CONTAINER_BY_FORMAT[format];
}

export function detectSoundFontContainer(bytes: Uint8Array): SoundFontContainerFormat | null {
  try {
    return parseHeader(bytes).container;
  } catch (error) {
    if (error instanceof SoundFontHeaderValidationError) {
      return null;
    }
    throw error;
  }
}

export function validateSoundFontHeader(
  bytes: Uint8Array,
  expectedFormat: SampleFormat,
): SoundFontHeaderInfo {
  const header = parseHeader(bytes);
  const expectedContainer = expectedSoundFontContainer(expectedFormat);

  if (header.container !== expectedContainer) {
    const expectedLabel = RIFF_FORM_TYPE_BY_CONTAINER[expectedContainer];
    throw new SoundFontHeaderValidationError(
      `Hlavička "${header.riffFormType}" neodpovídá formátu "${expectedFormat}" (očekáváno "${expectedLabel}")`,
    );
  }

  return header;
}
