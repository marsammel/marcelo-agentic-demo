import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './index.css'
import App from './App'
import { SideBySide } from './components/SideBySide'
import { LEGACY_URL, MODERN_URL } from './lib/api'
import { isCompareView } from './lib/view'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isCompareView(location.search) ? <SideBySide legacyUrl={LEGACY_URL} modernUrl={MODERN_URL} /> : <App />}
  </StrictMode>,
)
