import React from 'react'

interface Props {
  children: React.ReactNode
  fallbackTitle?: string
}

interface State {
  error: Error | null
}

/** Catches render errors of a tab so one broken view cannot white-screen the app. */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // eslint-disable-next-line no-console -- React error boundary convention
    console.error('[ErrorBoundary]', error, info.componentStack)
    try {
      window.electronAPI?.log('error', 'ui', `Render error: ${error.message}`)
    } catch {
      // ignore
    }
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="p-8 max-w-2xl mx-auto">
          <div className="p-6 bg-red-500/10 border border-red-500/30 rounded-2xl text-center space-y-3">
            <p className="text-base font-semibold text-red-300">{this.props.fallbackTitle || 'Произошла ошибка в этом разделе'}</p>
            <p className="text-sm text-red-200/80 font-mono break-words">{this.state.error.message}</p>
            <button
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-200 rounded-xl text-xs font-semibold transition"
            >
              Попробовать ещё раз
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
