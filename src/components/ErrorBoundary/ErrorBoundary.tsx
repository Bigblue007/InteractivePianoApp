import React from 'react'
import { i18n } from '../../locales'
import { logger } from '../../utils/logger'

interface ErrorBoundaryProps {
  children: React.ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string | null
}

/**
 * Global React ErrorBoundary capturing unexpected render errors and logging them via InAppLogger.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = {
      hasError: false,
      errorMessage: null,
    }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || i18n.t('common:errorBoundary.fallbackMessage'),
    }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logger.error('ErrorBoundary', error.message || 'Unhandled React render error', {
      name: error.name,
      componentStack: errorInfo.componentStack,
    })
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, errorMessage: null })
    window.location.reload()
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
            padding: '2rem',
            backgroundColor: '#111827',
            color: '#f9fafb',
            textAlign: 'center',
            gap: '1rem',
          }}
        >
          <h1 style={{ fontSize: '1.5rem', margin: 0 }}>
            {i18n.t('common:errorBoundary.title')}
          </h1>
          <p style={{ maxWidth: '32rem', color: '#d1d5db', margin: 0 }}>
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              padding: '0.625rem 1.25rem',
              borderRadius: '0.5rem',
              border: 'none',
              backgroundColor: '#2563eb',
              color: '#ffffff',
              cursor: 'pointer',
              fontSize: '0.95rem',
            }}
          >
            {i18n.t('common:errorBoundary.reload')}
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
