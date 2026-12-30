import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ALLOWED_SOUNDFONT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.sf2',
  '.sf3',
  '.sfogg',
  '.dls',
])

function normalizeForComparison(target: string): string {
  return process.platform === 'win32' ? target.toLowerCase() : target
}

/**
 * Fail-Fast validation ensuring `targetPath` resolves strictly inside one of `allowedRoots`.
 * Throws an Error when the path is invalid, contains null bytes, or escapes allowed roots.
 */
export function assertPathWithinRoots(
  targetPath: string,
  allowedRoots: readonly string[],
): string {
  if (typeof targetPath !== 'string' || targetPath.trim() === '') {
    throw new Error('Access denied: path must be a non-empty string')
  }

  if (targetPath.includes('\0')) {
    throw new Error('Access denied: path contains null byte')
  }

  if (allowedRoots.length === 0) {
    throw new Error('Access denied: no allowed root directories configured')
  }

  const resolvedTarget = resolve(targetPath)
  const comparableTarget = normalizeForComparison(resolvedTarget)

  for (const root of allowedRoots) {
    if (typeof root !== 'string' || root.trim() === '') {
      continue
    }
    const resolvedRoot = resolve(root)
    const comparableRoot = normalizeForComparison(resolvedRoot)
    const rel = relative(comparableRoot, comparableTarget)

    if (rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))) {
      return resolvedTarget
    }
  }

  throw new Error('Access denied: path is outside allowed directories')
}

/**
 * Resolves a relative resource path strictly within `baseRoot`.
 * Rejects absolute paths, leading slashes, null bytes, and directory traversal (`..`).
 */
export function resolveSafeRelativePath(baseRoot: string, relativePath: string): string {
  if (typeof relativePath !== 'string' || relativePath.trim() === '') {
    throw new Error('Access denied: relative path must be a non-empty string')
  }

  if (relativePath.includes('\0')) {
    throw new Error('Access denied: relative path contains null byte')
  }

  if (
    isAbsolute(relativePath) ||
    relativePath.startsWith('/') ||
    relativePath.startsWith('\\')
  ) {
    throw new Error('Access denied: expected a relative path')
  }

  const resolvedBase = resolve(baseRoot)
  const candidate = resolve(resolvedBase, relativePath)
  return assertPathWithinRoots(candidate, [resolvedBase])
}

/**
 * Allows only known SoundFont/DLS extensions for IPC sample reads.
 */
export function assertAllowedSoundFontExtension(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  if (!ALLOWED_SOUNDFONT_EXTENSIONS.has(ext)) {
    throw new Error('Access denied: unsupported soundbank file extension')
  }
  return ext
}

/**
 * Validates top-level navigation targets (`will-navigate`).
 * Allows only the dev server origin or the packaged renderer HTML file.
 */
export function isAllowedNavigationUrl(
  navigationUrl: string,
  rendererUrl: string | undefined,
  rendererHtmlPath: string,
): boolean {
  if (typeof navigationUrl !== 'string' || navigationUrl.trim() === '') {
    return false
  }

  let parsed: URL
  try {
    parsed = new URL(navigationUrl)
  } catch {
    return false
  }

  if (rendererUrl) {
    try {
      return parsed.origin === new URL(rendererUrl).origin
    } catch {
      return false
    }
  }

  if (parsed.protocol !== 'file:') {
    return false
  }

  try {
    const targetPath = normalizeForComparison(resolve(fileURLToPath(parsed)))
    const allowedPath = normalizeForComparison(resolve(rendererHtmlPath))
    return targetPath === allowedPath
  } catch {
    return false
  }
}

/**
 * Allows only `https:` and `http:` URLs for `shell.openExternal`.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return false
  }

  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}
