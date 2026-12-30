import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  assertAllowedSoundFontExtension,
  assertPathWithinRoots,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
  resolveSafeRelativePath,
} from './pathValidator'

const BASE_ROOT = resolve('tmp-test-root')
const USER_DATA_ROOT = join(BASE_ROOT, 'userData')
const PUBLIC_ROOT = join(BASE_ROOT, 'public')
const ALLOWED_ROOTS = [USER_DATA_ROOT, PUBLIC_ROOT]

describe('pathValidator', () => {
  describe('assertPathWithinRoots', () => {
    it('allows paths inside allowed roots', () => {
      const sampleFile = join(PUBLIC_ROOT, 'samples', 'piano', 'C4.mp3')
      expect(assertPathWithinRoots(sampleFile, ALLOWED_ROOTS)).toBe(resolve(sampleFile))

      const userFile = join(USER_DATA_ROOT, 'samples', 'pack1', 'a.wav')
      expect(assertPathWithinRoots(userFile, ALLOWED_ROOTS)).toBe(resolve(userFile))

      expect(assertPathWithinRoots(PUBLIC_ROOT, ALLOWED_ROOTS)).toBe(resolve(PUBLIC_ROOT))
    })

    it('rejects directory traversal escaping allowed roots', () => {
      const traversal = join(PUBLIC_ROOT, '..', '..', 'secret.txt')
      expect(() => assertPathWithinRoots(traversal, ALLOWED_ROOTS)).toThrow(/Access denied/)
    })

    it('rejects absolute paths outside allowed roots', () => {
      const outsidePath = process.platform === 'win32' ? 'C:\\Windows\\System32\\cmd.exe' : '/etc/passwd'
      expect(() => assertPathWithinRoots(outsidePath, ALLOWED_ROOTS)).toThrow(/Access denied/)
    })

    it('rejects sibling prefix attack directories', () => {
      const siblingPrefix = `${PUBLIC_ROOT}-evil`
      expect(() => assertPathWithinRoots(join(siblingPrefix, 'file.mp3'), ALLOWED_ROOTS)).toThrow(
        /Access denied/,
      )
    })

    it('rejects empty strings and null bytes', () => {
      expect(() => assertPathWithinRoots('', ALLOWED_ROOTS)).toThrow(/Access denied/)
      expect(() => assertPathWithinRoots('   ', ALLOWED_ROOTS)).toThrow(/Access denied/)
      expect(() =>
        assertPathWithinRoots(join(PUBLIC_ROOT, 'bad\0file.mp3'), ALLOWED_ROOTS),
      ).toThrow(/null byte/)
    })
  })

  describe('resolveSafeRelativePath', () => {
    it('resolves valid relative paths within base root', () => {
      const resolved = resolveSafeRelativePath(PUBLIC_ROOT, 'samples/piano/C4.mp3')
      expect(resolved).toBe(resolve(PUBLIC_ROOT, 'samples', 'piano', 'C4.mp3'))
    })

    it('rejects traversal, leading slashes, absolute paths, and null bytes', () => {
      expect(() => resolveSafeRelativePath(PUBLIC_ROOT, '../secret.txt')).toThrow(/Access denied/)
      expect(() => resolveSafeRelativePath(PUBLIC_ROOT, '/samples/C4.mp3')).toThrow(/relative path/)
      expect(() => resolveSafeRelativePath(PUBLIC_ROOT, '\\samples\\C4.mp3')).toThrow(
        /relative path/,
      )
      expect(() => resolveSafeRelativePath(PUBLIC_ROOT, '')).toThrow(/Access denied/)
      expect(() => resolveSafeRelativePath(PUBLIC_ROOT, 'a\0b.mp3')).toThrow(/null byte/)
    })
  })

  describe('isSafeExternalUrl', () => {
    it('allows https and http URLs', () => {
      expect(isSafeExternalUrl('https://openrouter.ai/docs')).toBe(true)
      expect(isSafeExternalUrl('http://localhost:3000')).toBe(true)
    })

    it('rejects dangerous or invalid URLs', () => {
      expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false)
      expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
      expect(isSafeExternalUrl('cmd://calc')).toBe(false)
      expect(isSafeExternalUrl('not-a-url')).toBe(false)
      expect(isSafeExternalUrl('')).toBe(false)
    })
  })

  describe('assertAllowedSoundFontExtension', () => {
    it('allows supported SoundFont and DLS extensions case-insensitively', () => {
      expect(assertAllowedSoundFontExtension('/soundfonts/Piano.SF2')).toBe('.sf2')
      expect(assertAllowedSoundFontExtension('/soundfonts/MuseScore.sf3')).toBe('.sf3')
      expect(assertAllowedSoundFontExtension('/soundfonts/pack.sfogg')).toBe('.sfogg')
      expect(assertAllowedSoundFontExtension('/soundfonts/legacy.DLS')).toBe('.dls')
    })

    it('rejects non-soundbank extensions', () => {
      expect(() => assertAllowedSoundFontExtension('/secrets/openrouter-api-key.bin')).toThrow(
        /Access denied/,
      )
      expect(() => assertAllowedSoundFontExtension('/soundfonts/manifest.json')).toThrow(
        /Access denied/,
      )
      expect(() => assertAllowedSoundFontExtension('/soundfonts/readme.txt')).toThrow(
        /Access denied/,
      )
      expect(() => assertAllowedSoundFontExtension('/soundfonts/noext')).toThrow(/Access denied/)
    })
  })

  describe('isAllowedNavigationUrl', () => {
    const rendererHtmlPath = resolve(BASE_ROOT, 'out', 'renderer', 'index.html')

    it('allows only matching dev origin when ELECTRON_RENDERER_URL is set', () => {
      const devUrl = 'http://localhost:5178'
      expect(isAllowedNavigationUrl('http://localhost:5178/', devUrl, rendererHtmlPath)).toBe(true)
      expect(isAllowedNavigationUrl('http://localhost:5178/sub', devUrl, rendererHtmlPath)).toBe(
        true,
      )
      expect(isAllowedNavigationUrl('http://localhost:9999/', devUrl, rendererHtmlPath)).toBe(false)
      expect(isAllowedNavigationUrl('https://evil.example/', devUrl, rendererHtmlPath)).toBe(false)
    })

    it('allows only the packaged renderer HTML file in production mode', () => {
      const fileUrl = new URL('file:///')
      const normalized = rendererHtmlPath.replace(/\\/g, '/')
      const allowedUrl =
        process.platform === 'win32'
          ? `file:///${normalized}`
          : `${fileUrl.protocol}//${normalized}`
      expect(isAllowedNavigationUrl(allowedUrl, undefined, rendererHtmlPath)).toBe(true)
      expect(isAllowedNavigationUrl('https://evil.example/', undefined, rendererHtmlPath)).toBe(
        false,
      )
      expect(isAllowedNavigationUrl('file:///etc/passwd', undefined, rendererHtmlPath)).toBe(false)
      expect(isAllowedNavigationUrl('not-a-url', undefined, rendererHtmlPath)).toBe(false)
    })
  })
})
