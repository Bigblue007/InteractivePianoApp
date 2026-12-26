import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SafeStorageAdapter, SecretStore, assertSecretKey } from './secretStore'

function createMockStorage(options?: { available?: boolean; shouldReEncrypt?: boolean }): SafeStorageAdapter {
  const available = options?.available ?? true
  const shouldReEncrypt = options?.shouldReEncrypt ?? false

  return {
    isAsyncEncryptionAvailable: vi.fn(async () => available),
    encryptStringAsync: vi.fn(async (plainText: string) =>
      Buffer.from(`enc:${plainText}`, 'utf-8'),
    ),
    decryptStringAsync: vi.fn(async (encrypted: Buffer) => {
      const text = encrypted.toString('utf-8')
      if (!text.startsWith('enc:')) {
        throw new Error('Corrupted payload')
      }
      return {
        result: text.slice(4),
        shouldReEncrypt,
      }
    }),
  }
}

describe('secretStore', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'harmonia-secret-store-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('validates whitelisted secret keys only', () => {
    expect(assertSecretKey('openrouter-api-key')).toBe('openrouter-api-key')
    expect(() => assertSecretKey('other-key')).toThrow(/invalid secret key/)
    expect(() => assertSecretKey('../escape')).toThrow(/invalid secret key/)
    expect(() => assertSecretKey(123)).toThrow(/invalid secret key/)
  })

  it('stores, checks, reads internally, and deletes a secret', async () => {
    const storage = createMockStorage()
    const store = new SecretStore(tempDir, storage)

    expect(await store.isAvailable()).toBe(true)
    expect(await store.hasSecret('openrouter-api-key')).toBe(false)
    expect(await store.getSecret('openrouter-api-key')).toBeNull()

    await store.setSecret('openrouter-api-key', 'sk-or-test-12345')
    expect(await store.hasSecret('openrouter-api-key')).toBe(true)
    expect(await store.getSecret('openrouter-api-key')).toBe('sk-or-test-12345')

    await store.deleteSecret('openrouter-api-key')
    expect(await store.hasSecret('openrouter-api-key')).toBe(false)
    expect(await store.getSecret('openrouter-api-key')).toBeNull()
  })

  it('rejects empty values and unavailable OS encryption', async () => {
    const availableStore = new SecretStore(tempDir, createMockStorage({ available: true }))
    await expect(availableStore.setSecret('openrouter-api-key', '   ')).rejects.toThrow(
      /non-empty string/,
    )

    const unavailableStore = new SecretStore(tempDir, createMockStorage({ available: false }))
    expect(await unavailableStore.isAvailable()).toBe(false)
    await expect(
      unavailableStore.setSecret('openrouter-api-key', 'sk-or-test'),
    ).rejects.toThrow(/not available/)
  })

  it('re-encrypts stored secret when shouldReEncrypt is true', async () => {
    const storage = createMockStorage({ shouldReEncrypt: true })
    const store = new SecretStore(tempDir, storage)

    await store.setSecret('openrouter-api-key', 'sk-or-rotate')
    expect(storage.encryptStringAsync).toHaveBeenCalledTimes(1)

    const value = await store.getSecret('openrouter-api-key')
    expect(value).toBe('sk-or-rotate')
    expect(storage.encryptStringAsync).toHaveBeenCalledTimes(2)
  })
})
