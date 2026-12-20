import { createRoot } from 'react-dom/client'
import { KonpyuuTAShell } from '../ui/konpyuuta/KonpyuuTAShell'
import { usePanelStore } from '../stores/panelStore'
import { openPortalApp } from '../../../packages/konpyuuta/src/lib/portalApps'

// Real service wiring, development only. No substituted data or intercepted requests.
if (import.meta.env.DEV) {
  usePanelStore.setState({ osActive: true })
  const params = new URLSearchParams(window.location.search)
  const requested = params.get('app')
  const choices = { help: 'Help', guides: 'Guides', mutanttube: 'TinyTubes', mutantbook: 'Guestbook', messenger: 'Messenger', mutantmail: 'Postbox', settings: 'Settings' }
  const app = requested && requested in choices ? requested as keyof typeof choices : 'mutanttube'
  // ?app=home shows the bare desktop; otherwise open the requested app.
  if (requested !== 'home' && requested !== 'netscape') openPortalApp(app)
  createRoot(document.getElementById('root')!).render(<><KonpyuuTAShell />{params.get('capture') !== '1' && <div style={{position:'fixed',bottom:28,left:0,right:0,zIndex:100000,padding:'6px 12px',background:'#081309',color:'#b3cd95',font:'10px monospace'}}>Live social preview · Real services · Drafts stay on this device</div>}</>)
}
