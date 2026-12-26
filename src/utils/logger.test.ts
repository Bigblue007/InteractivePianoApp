import { describe, expect, it } from 'vitest'
import { InAppLogger, redactSensitiveData } from './logger'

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
})
