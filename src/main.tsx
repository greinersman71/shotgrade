import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/dm-serif-display/latin-400.css'
import './index.css'
import App from './App.tsx'
import { clearEmptyPractices, forgetOldCourseKey, upgradePresetRounds } from './data/db'

void forgetOldCourseKey().catch(() => undefined)
void upgradePresetRounds().catch(() => undefined)
void clearEmptyPractices().catch(() => undefined)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
