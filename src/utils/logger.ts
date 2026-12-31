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
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g,
  /(?<![a-z0-9_])(api[_-]?key|token|secret|password|authorization)\s*[:=]\s*['"]?[^'"\s,}]+['"]?/gi,
]

const SENSITIVE_KEY_NAME_REGEX = /key|token|secret|password|authorization|auth/i
// LLM token usage metrics contain "token" but are non-sensitive statistics.
const TOKEN_METRICS_KEY_REGEX =
  /^(prompt_tokens|completion_tokens|total_tokens|cached_tokens|reasoning_tokens|prompt_tokens_details|completion_tokens_details|[a-z0-9_]*_tokens)$/i

/**
 * Redacts known secret/API key/JWT patterns from log messages and serialized payloads.
 */
export function redactSensitiveData(input: string): string {
  let output = input
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, (match, keyName?: string) => {
      if (match.toLowerCase().startsWith('bearer ')) {
        return 'Bearer [REDACTED]'
      }
      if (match.startsWith('eyJ')) {
        return 'eyJ***[REDACTED]'
      }
      if (typeof keyName === 'string' && keyName.length > 0 && /[:=]/.test(match)) {
        if (TOKEN_METRICS_KEY_REGEX.test(keyName)) {
          return match
        }
        const separator = match.includes('=') ? '=' : ': '
        return `${keyName}${separator}[REDACTED]`
      }
      return '[REDACTED]'
    })
  }
  return output
}

/**
 * Recursively sanitizes structured payloads while preserving LLM *_tokens metrics
 * and guarding against circular references.
 */
export function sanitizeLogData(data: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (data === null || data === undefined) {
    return data
  }
  if (typeof data === 'string') {
    return redactSensitiveData(data)
  }
  if (typeof data === 'number' || typeof data === 'boolean' || typeof data === 'bigint') {
    return data
  }
  if (data instanceof Error) {
    return {
      name: data.name,
      message: redactSensitiveData(data.message),
      stack: data.stack ? redactSensitiveData(data.stack) : undefined,
    }
  }
  if (typeof data === 'object') {
    if (seen.has(data)) {
      return '[Circular Reference]'
    }
    seen.add(data)

    if (Array.isArray(data)) {
      return data.map((item) => sanitizeLogData(item, seen))
    }

    const sanitized: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data)) {
      if (TOKEN_METRICS_KEY_REGEX.test(key)) {
        sanitized[key] = sanitizeLogData(value, seen)
      } else if (SENSITIVE_KEY_NAME_REGEX.test(key)) {
        sanitized[key] = '[REDACTED]'
      } else {
        sanitized[key] = sanitizeLogData(value, seen)
      }
    }
    return sanitized
  }
  return redactSensitiveData(String(data))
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
    return JSON.stringify(sanitizeLogData(data))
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
