import { useWindowStore, WORKSPACE_COUNT } from '../stores/windowStore'

export function BottomPanel() {
  const windows = useWindowStore((s) => s.windows)
  const current = useWindowStore((s) => s.currentWorkspace)
  return <footer className="lx-panel lx-bottom">
    <button className="lx-panel-btn lx-show-desktop" aria-label="Show desktop" title="Show desktop" onClick={() => useWindowStore.getState().showDesktop()}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M5 14h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
    </button>
    <div className="lx-spaces" role="group" aria-label="Workspaces">
      {Array.from({ length: WORKSPACE_COUNT }, (_, index) => {
        const count = Object.values(windows).filter((w) => w.workspace === index).length
        return <button key={index} className="lx-space" aria-pressed={index === current} aria-label={`Workspace ${index + 1}, ${count} ${count === 1 ? 'window' : 'windows'}`} title={`Workspace ${index + 1} · ${count} ${count === 1 ? 'window' : 'windows'}`} onClick={() => useWindowStore.getState().switchWorkspace(index)}>
          {index + 1}<i data-occupied={count > 0 || undefined} aria-hidden="true" />
        </button>
      })}
    </div>
  </footer>
}
