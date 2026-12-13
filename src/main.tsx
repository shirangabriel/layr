import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyTheme, loadThemeMode } from './theme'

// Preview on a real device (src/preview): one screen, full screen, no canvas.
const PreviewApp = lazy(() => import('./preview/PreviewApp.tsx'))
const isPreview = window.location.pathname === '/preview'

if (!isPreview) applyTheme(loadThemeMode())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isPreview ? (
      <Suspense fallback={null}>
        <PreviewApp />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
