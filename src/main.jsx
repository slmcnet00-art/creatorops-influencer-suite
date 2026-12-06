import { prepareWorkspaceCache } from './workspaceCache.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

async function start() {
  await prepareWorkspaceCache('creatorops.workspace.v2')
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
start()
