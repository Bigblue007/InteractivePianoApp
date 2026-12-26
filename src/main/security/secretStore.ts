import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const ALLOWED_SECRET_KEYS = ['openrouter-api-key'] as const
export type SecretKey = (typeof ALLOWED_SECRET_KEYS)[number]

export interface SafeStorageAdapter {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(plainText: string): Promise<Buffer>
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt?: boolean }>
}

/**
 * Fail-Fast validator ensuring only explicitly whitelisted secret keys are accepted.
 */
export function assertSecretKey(key: unknown): SecretKey {
  if (typeof key !== 'string' || !(ALLOWED_SECRET_KEYS as readonly string[]).includes(key)) {
    throw new Error('Access denied: invalid secret key')
  }
  return key as SecretKey
}

/**
 * Encrypted OS keychain-backed secret store (Electron safeStorage async API).
 * Plaintext values are never logged and `getSecret` must NEVER be exposed over IPC.
 */
export class SecretStore {
  constructor(
    private readonly secretsDir: string,
    private readonly storage: SafeStorageAdapter,
  ) {}

  private getSecretFilePath(key: SecretKey): string {
    return join(this.secretsDir, `${key}.bin`)
  }

  async isAvailable(): Promise<boolean> {
    return this.storage.isAsyncEncryptionAvailable()
  }

  async setSecret(key: SecretKey, value: string): Promise<void> {
    const validatedKey = assertSecretKey(key)
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error('Secret value must be a non-empty string')
    }

    const available = await this.storage.isAsyncEncryptionAvailable()
    if (!available) {
      throw new Error('Secure OS encryption is not available')
    }

    const encrypted = await this.storage.encryptStringAsync(value)
    await mkdir(this.secretsDir, { recursive: true })
    await writeFile(this.getSecretFilePath(validatedKey), encrypted, { mode: 0o600 })
  }

  async hasSecret(key: SecretKey): Promise<boolean> {
    const value = await this.getSecret(key)
    return value !== null && value.length > 0
  }

  async deleteSecret(key: SecretKey): Promise<void> {
    const validatedKey = assertSecretKey(key)
    await rm(this.getSecretFilePath(validatedKey), { force: true })
  }

  /**
   * Internal Main-process-only secret retrieval. Never expose this via IPC to the renderer.
   */
  async getSecret(key: SecretKey): Promise<string | null> {
    const validatedKey = assertSecretKey(key)
    const filePath = this.getSecretFilePath(validatedKey)

    let encrypted: Buffer
    try {
      encrypted = await readFile(filePath)
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        (error as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        return null
      }
      throw error
    }

    const available = await this.storage.isAsyncEncryptionAvailable()
    if (!available) {
      throw new Error('Secure OS encryption is not available')
    }

    const decrypted = await this.storage.decryptStringAsync(encrypted)
    if (decrypted.shouldReEncrypt) {
      const reEncrypted = await this.storage.encryptStringAsync(decrypted.result)
      await mkdir(this.secretsDir, { recursive: true })
      await writeFile(filePath, reEncrypted, { mode: 0o600 })
    }

    return decrypted.result
  }
}
