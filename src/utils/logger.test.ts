import { describe, expect, it } from 'vitest'
import { InAppLogger, redactSensitiveData, sanitizeLogData } from './logger'

describe('InAppLogger', () => {
  it('enforces ring buffer capacity by evicting oldest entries', () => {
    const testLogger = new InAppLogger(3)
    testLogger.info('test', 'msg-1')
    testLogger.info('test', 'msg-2')
    testLogger.warn('test', 'msg-3')
    testLogger.error('test', 'msg-4')

    const entries = testLogger.getEntries()
    expect(entries).toHaveLength(3)
    expect(entries.map((e) => e.message)).toEqual(['msg-2', 'msg-3', 'msg-4'])
  })

  it('redacts API keys, bearer tokens, and secret assignments', () => {
    const raw =
      'key=sk-or-v1-abcdef1234567890 auth=Bearer my.jwt.token apiKey=supersecret123 sk-1234567890abcd'
    const redacted = redactSensitiveData(raw)

    expect(redacted).not.toContain('sk-or-v1-abcdef1234567890')
    expect(redacted).not.toContain('my.jwt.token')
    expect(redacted).not.toContain('supersecret123')
    expect(redacted).not.toContain('sk-1234567890abcd')
    expect(redacted).toContain('[REDACTED]')
  })

  it('exports entries to Markdown and supports clear()', () => {
    const testLogger = new InAppLogger(10)
    expect(testLogger.exportMarkdown()).toContain('No log entries recorded')

    testLogger.info('MIDI', 'Connected device', { name: 'Yamaha' })
    testLogger.error('Audio', 'Failed load', new Error('sk-or-secret999'))

    const md = testLogger.exportMarkdown()
    expect(md).toContain('# Harmonia Desktop — Diagnostic Log')
    expect(md).toContain('`[INFO]`')
    expect(md).toContain('`[ERROR]`')
    expect(md).toContain('**MIDI**')
    expect(md).not.toContain('sk-or-secret999')
    expect(md).toContain('[REDACTED]')

    testLogger.clear()
    expect(testLogger.getEntries()).toHaveLength(0)
  })

  it('redacts JWT tokens while preserving LLM *_tokens usage metrics', () => {
    const fakeJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturePart123'
    const text = `jwt=${fakeJwt} prompt_tokens=128 total_tokens=256`
    const redacted = redactSensitiveData(text)

    expect(redacted).not.toContain('eyJzdWIiOiIxMjM0NTY3ODkwIn0')
    expect(redacted).toContain('eyJ***[REDACTED]')
    expect(redacted).toContain('prompt_tokens=128')
    expect(redacted).toContain('total_tokens=256')

    const testLogger = new InAppLogger(5)
    const entry = testLogger.info('AI', 'Completion usage', {
      prompt_tokens: 120,
      completion_tokens: 45,
      total_tokens: 165,
      apiKey: 'secret-value',
      nested: {
        authToken: fakeJwt,
        cached_tokens: 32,
      },
    })

    expect(entry.data).toContain('"prompt_tokens":120')
    expect(entry.data).toContain('"completion_tokens":45')
    expect(entry.data).toContain('"total_tokens":165')
    expect(entry.data).toContain('"cached_tokens":32')
    expect(entry.data).toContain('"apiKey":"[REDACTED]"')
    expect(entry.data).toContain('"authToken":"[REDACTED]"')
    expect(entry.data).not.toContain('secret-value')
    expect(entry.data).not.toContain('eyJzdWIiOiIxMjM0NTY3ODkwIn0')
  })

  it('handles circular object references safely without throwing', () => {
    const payload: Record<string, unknown> = {
      name: 'Stage',
      secret: 'top-secret',
    }
    payload.self = payload

    const sanitized = sanitizeLogData(payload) as Record<string, unknown>
    expect(sanitized.name).toBe('Stage')
    expect(sanitized.secret).toBe('[REDACTED]')
    expect(sanitized.self).toBe('[Circular Reference]')

    const testLogger = new InAppLogger(5)
    const entry = testLogger.warn('UI', 'Circular payload', payload)
    expect(entry.data).toContain('[Circular Reference]')
    expect(entry.data).not.toContain('top-secret')
  })
})
