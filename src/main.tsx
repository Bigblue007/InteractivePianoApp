import React from 'react'
import ReactDOM from 'react-dom/client'
import './locales'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary/ErrorBoundary'
import { audioRuntime } from './services/audio/AudioRuntime'
import { useLocaleStore } from './stores/useLocaleStore'
import './index.css'

useLocaleStore.getState().syncLocaleRuntime()

window.addEventListener('beforeunload', () => {
  audioRuntime.dispose()
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
