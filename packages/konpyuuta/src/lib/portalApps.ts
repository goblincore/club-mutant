import { useWindowStore } from '../stores/windowStore'
import { useMessengerStore } from '../stores/messengerStore'

export const PORTAL_APPS = [
  { app: 'mutanttube', name: 'TinyTubes', group: 'Internet', size: { width: 980, height: 680 } },
  { app: 'messenger', name: 'Messenger', group: 'Internet', size: { width: 320, height: 520 } },
  { app: 'mutantbook', name: 'Guestbook', group: 'Internet', size: { width: 820, height: 600 } },
  { app: 'mutantmail', name: 'Postbox', group: 'Internet', size: { width: 860, height: 600 } },
  { app: 'help', name: 'Help', group: 'Help', size: { width: 620, height: 520 } },
  { app: 'guides', name: 'Guides', group: 'Help', size: { width: 620, height: 520 } },
  { app: 'settings', name: 'Settings', group: 'System', size: { width: 480, height: 500 } },
] as const
export type PortalAppId = typeof PORTAL_APPS[number]['app']

export function portalApp(app: string) {
  return PORTAL_APPS.find((entry) => entry.app === app)
}

// Opens an app, or brings its existing window forward (switching workspace and
// restoring it if needed). One window per app keeps the window list simple.
export function openPortalApp(app: PortalAppId) {
  const entry = portalApp(app)!
  const store = useWindowStore.getState()
  // Launching Messenger always lands on the buddy list; drafts are kept in the store.
  if (app === 'messenger') useMessengerStore.getState().setActiveConversation(null)
  const existing = Object.values(store.windows).find((window) => window.app === app)
  if (existing) store.restoreWindow(existing.id)
  else store.openWindow(app, { title: entry.name, size: entry.size })
}
