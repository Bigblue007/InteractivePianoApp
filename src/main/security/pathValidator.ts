import { isAbsolute, relative, resolve, sep } from 'node:path'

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
