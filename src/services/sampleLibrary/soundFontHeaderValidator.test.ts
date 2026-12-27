import { describe, expect, it } from 'vitest';
import {
  SOUND_FONT_HEADER_BYTES,
  SoundFontHeaderValidationError,
  detectSoundFontContainer,
  expectedSoundFontContainer,
  validateSoundFontHeader,
} from './soundFontHeaderValidator';

function createRiffHeader(formType: string, riffSize = 4): Uint8Array {
  const header = new Uint8Array(SOUND_FONT_HEADER_BYTES);
  header.set([0x52, 0x49, 0x46, 0x46], 0);
  new DataView(header.buffer).setUint32(4, riffSize, true);
  for (let index = 0; index < 4; index += 1) {
    header[8 + index] = formType.charCodeAt(index);
  }
  return header;
}

describe('soundFontHeaderValidator', () => {
  it('accepts RIFF/sfbk headers for sf2, sf3 and sfogg', () => {
    const header = createRiffHeader('sfbk', 39900964);

    for (const format of ['sf2', 'sf3', 'sfogg'] as const) {
      const info = validateSoundFontHeader(header, format);
      expect(info).toEqual({
        container: 'sfbk',
        riffFormType: 'sfbk',
        declaredRiffSize: 39900964,
      });
      expect(expectedSoundFontContainer(format)).toBe('sfbk');
    }
  });

  it('accepts RIFF/DLS header with trailing space for dls', () => {
    const header = createRiffHeader('DLS ', 4);
    const info = validateSoundFontHeader(header, 'dls');

    expect(info.container).toBe('dls');
    expect(info.riffFormType).toBe('DLS ');
    expect(expectedSoundFontContainer('dls')).toBe('dls');
  });

  it('accepts the real MuseScore_General.sf3 header bytes', () => {
    const realHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0xd7, 0x60, 0x02, 0x73, 0x66, 0x62, 0x6b,
    ]);

    const info = validateSoundFontHeader(realHeader, 'sf3');
    expect(info.container).toBe('sfbk');
    expect(info.declaredRiffSize).toBe(39900964);
    expect(info.declaredRiffSize + 8).toBe(39900972);
  });

  it('handles Uint8Array views with a non-zero byte offset', () => {
    const source = createRiffHeader('sfbk', 16);
    const padded = new Uint8Array(source.byteLength + 7);
    padded.set(source, 5);
    const view = padded.subarray(5, 5 + source.byteLength);

    expect(validateSoundFontHeader(view, 'sf3').declaredRiffSize).toBe(16);
  });

  it('rejects HTML and other non-RIFF payloads', () => {
    const html = new TextEncoder().encode('<!DOCTYPE html><html><body>Not a soundfont</body></html>');
    const wave = createRiffHeader('WAVE', 4);
    const bigEndian = new Uint8Array([
      0x52, 0x49, 0x46, 0x58, 0x04, 0x00, 0x00, 0x00, 0x73, 0x66, 0x62, 0x6b,
    ]);

    expect(() => validateSoundFontHeader(html, 'sf3')).toThrow(SoundFontHeaderValidationError);
    expect(() => validateSoundFontHeader(wave, 'sf3')).toThrow(/sfbk/);
    expect(() => validateSoundFontHeader(bigEndian, 'sf3')).toThrow(SoundFontHeaderValidationError);
  });

  it('rejects truncated headers and invalid declared RIFF sizes', () => {
    expect(() => validateSoundFontHeader(new Uint8Array([0x52, 0x49, 0x46]), 'sf3')).toThrow(
      /příliš krátký/,
    );
    expect(() => validateSoundFontHeader(new Uint8Array(0), 'sf3')).toThrow(/příliš krátký/);
    expect(() => validateSoundFontHeader(createRiffHeader('sfbk', 0), 'sf3')).toThrow(
      /Neplatná deklarovaná velikost/,
    );
    expect(() => validateSoundFontHeader(createRiffHeader('sfbk', 3), 'sf3')).toThrow(
      /Neplatná deklarovaná velikost/,
    );
  });

  it('rejects a valid container that does not match the expected format', () => {
    expect(() => validateSoundFontHeader(createRiffHeader('sfbk'), 'dls')).toThrow(
      /neodpovídá formátu "dls"/,
    );
    expect(() => validateSoundFontHeader(createRiffHeader('DLS '), 'sf2')).toThrow(
      /neodpovídá formátu "sf2"/,
    );
    expect(() => validateSoundFontHeader(createRiffHeader('DLS '), 'sfogg')).toThrow(
      /neodpovídá formátu "sfogg"/,
    );
  });

  it('detects container type without throwing on invalid input', () => {
    expect(detectSoundFontContainer(createRiffHeader('sfbk'))).toBe('sfbk');
    expect(detectSoundFontContainer(createRiffHeader('DLS '))).toBe('dls');
    expect(detectSoundFontContainer(createRiffHeader('WAVE'))).toBeNull();
    expect(detectSoundFontContainer(new TextEncoder().encode('<html>invalid</html>'))).toBeNull();
    expect(detectSoundFontContainer(new Uint8Array())).toBeNull();
  });
});
