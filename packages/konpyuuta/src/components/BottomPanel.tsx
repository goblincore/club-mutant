import { useWindowStore, WORKSPACE_COUNT } from '../stores/windowStore'
import { PORTAL_APPS, openPortalApp } from '../lib/portalApps'
import { PORTAL_ICONS } from '../lib/socialIcons'

const SPACE_NAMES = ['1', '2', '3', '4']

// The front panel, after CDE, as a floating dock: app launchers with running lights, then workspaces.
export function BottomPanel() {
  const windows = useWindowStore((s) => s.windows)
  const current = useWindowStore((s) => s.currentWorkspace)
  const activeId = useWindowStore((s) => s.activeWindowId)
  return <footer className="lx-panel lx-bottom" aria-label="Front panel">
    <div className="lx-front">
      <button className="lx-dock-btn lx-show-desktop" aria-label="Show desktop" title="Show desktop" onClick={() => useWindowStore.getState().showDesktop()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8 20h8M12 16.5V20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
      <span className="lx-front-sep" aria-hidden="true" />
      <div className="lx-launchers" role="group" aria-label="Applications">
        {PORTAL_APPS.map(({ app, name }) => {
          const mine = Object.values(windows).filter((w) => w.app === app)
          const running = mine.length > 0
          const active = mine.some((w) => w.id === activeId && !w.minimized && w.workspace === current)
          return <button key={app} className="lx-dock-btn" aria-label={name} title={name} data-running={running || undefined} data-active={active || undefined} onClick={() => openPortalApp(app)}>
            <img src={PORTAL_ICONS[app]} alt="" draggable={false} /><i aria-hidden="true" />
          </button>
        })}
      </div>
      <span className="lx-front-sep" aria-hidden="true" />
      <div className="lx-spaces" role="group" aria-label="Workspaces">
        {Array.from({ length: WORKSPACE_COUNT }, (_, index) => {
          const count = Object.values(windows).filter((w) => w.workspace === index).length
          return <button key={index} className="lx-space" aria-pressed={index === current} aria-label={`Workspace ${SPACE_NAMES[index]}, ${count} ${count === 1 ? 'window' : 'windows'}`} title={`Workspace ${SPACE_NAMES[index]} · ${count} ${count === 1 ? 'window' : 'windows'}`} onClick={() => useWindowStore.getState().switchWorkspace(index)}>
            {SPACE_NAMES[index]}<i data-occupied={count > 0 || undefined} aria-hidden="true" />
          </button>
        })}
      </div>
    </div>
  </footer>
}
