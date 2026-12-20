import { MutantTube } from './apps/MutantTube'
import { MutantBook } from './apps/MutantBook'
import { MutantMail } from './apps/MutantMail'
import { Messenger } from './apps/Messenger'
import { PortalGuide } from './apps/PortalGuide'
import { DesktopSettings } from './apps/DesktopSettings'

interface AppRouterProps {
  windowId?: string
  app: string
  props?: Record<string, unknown>
  // Whether the window is on screen, and whether it has keyboard focus.
  visible?: boolean
  active?: boolean
}

export function AppRouter({ app, windowId, visible = true, active = true }: AppRouterProps) {
  switch (app) {
    case 'mutanttube': return <MutantTube />
    case 'mutantbook': return <MutantBook />
    case 'mutantmail': return <MutantMail />
    case 'messenger': return <Messenger windowId={windowId} isOpen={visible} focused={active} compact />
    case 'settings': return <DesktopSettings />
    case 'help': return <PortalGuide />
    case 'guides': return <PortalGuide guides />
    default: return null
  }
}
