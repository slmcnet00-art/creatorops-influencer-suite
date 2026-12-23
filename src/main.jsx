import { prepareWorkspaceCache } from './workspaceCache.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import AppErrorBoundary from './AppErrorBoundary.js'

async function start() {
  await prepareWorkspaceCache('creatorops.workspace.v2')
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>,
  )
}
start()
