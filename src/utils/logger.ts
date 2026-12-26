export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntry {
  timestamp: string
  level: LogLevel
  scope: string
  message: string
  data?: string
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /sk-or-[A-Za-z0-9_-]+/g,
  /sk-[A-Za-z0-9_-]{10,}/g,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /(api[_-]?key|token|secret|password)\s*[:=]\s*['"]?[^'"\s,}]+['"]?/gi,
]

/**
 * Redacts known secret/API key patterns from log messages and serialized payloads.
 */
export function redactSensitiveData(input: string): string {
  let output = input
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, (match, keyName?: string) => {
      if (match.toLowerCase().startsWith('bearer ')) {
        return 'Bearer [REDACTED]'
      }
      if (typeof keyName === 'string' && keyName.length > 0 && /[:=]/.test(match)) {
        const separator = match.includes('=') ? '=' : ': '
        return `${keyName}${separator}[REDACTED]`
      }
      return '[REDACTED]'
    })
  }
  return output
}

function serializeData(data: unknown): string | undefined {
  if (data === undefined) {
    return undefined
  }
  if (data instanceof Error) {
    return redactSensitiveData(data.stack || `${data.name}: ${data.message}`)
  }
  if (typeof data === 'string') {
    return redactSensitiveData(data)
  }
  try {
    return redactSensitiveData(JSON.stringify(data))
  } catch {
    return redactSensitiveData(String(data))
  }
}

/**
 * Lightweight in-memory ring-buffer logger with automatic secret redaction and Markdown export.
 */
export class InAppLogger {
  private entries: LogEntry[] = []

  constructor(private readonly maxEntries: number = 200) {
    if (!Number.isInteger(maxEntries) || maxEntries <= 0) {
      throw new Error('InAppLogger maxEntries must be a positive integer')
    }
  }

  private push(level: LogLevel, scope: string, message: string, data?: unknown): LogEntry {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message: redactSensitiveData(message),
      data: serializeData(data),
    }

    if (this.entries.length >= this.maxEntries) {
      this.entries = [...this.entries.slice(this.entries.length - this.maxEntries + 1), entry]
    } else {
      this.entries = [...this.entries, entry]
    }

    if (import.meta.env.DEV) {
      if (level === 'warn') {
        console.warn(`[${entry.scope}] ${entry.message}`, entry.data)
      } else if (level === 'error') {
        console.error(`[${entry.scope}] ${entry.message}`, entry.data)
      }
    }

    return entry
  }

  debug(scope: string, message: string, data?: unknown): LogEntry {
    return this.push('debug', scope, message, data)
  }

  info(scope: string, message: string, data?: unknown): LogEntry {
    return this.push('info', scope, message, data)
  }

  warn(scope: string, message: string, data?: unknown): LogEntry {
    return this.push('warn', scope, message, data)
  }

  error(scope: string, message: string, data?: unknown): LogEntry {
    return this.push('error', scope, message, data)
  }

  getEntries(): readonly LogEntry[] {
    return [...this.entries]
  }

  clear(): void {
    this.entries = []
  }

  exportMarkdown(): string {
    const header = [
      '# Harmonia Desktop — Diagnostic Log',
      '',
      `Entries: ${this.entries.length} / ${this.maxEntries}`,
      '',
    ]

    if (this.entries.length === 0) {
      return [...header, '_No log entries recorded._'].join('\n')
    }

    const rows = this.entries.map((entry) => {
      const dataPart = entry.data ? ` | \`${entry.data}\`` : ''
      return `- **${entry.timestamp}** \`[${entry.level.toUpperCase()}]\` **${entry.scope}**: ${entry.message}${dataPart}`
    })

    return [...header, ...rows].join('\n')
  }
}

export const logger = new InAppLogger(200)
