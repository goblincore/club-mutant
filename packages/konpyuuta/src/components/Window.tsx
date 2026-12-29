import { useCallback, type ReactNode } from 'react'
import { useWindow } from '../hooks/useWindow'
import { useDrag } from '../hooks/useDrag'
import { useResize, type ResizeEdge } from '../hooks/useResize'
import { useWindowStore, PANEL_TOP, PANEL_BOTTOM } from '../stores/windowStore'
import { PORTAL_ICONS } from '../lib/socialIcons'
import { AudioManager } from '../lib/audioManager'
import { getStage } from '../lib/stage'
import { AppErrorBoundary } from './AppErrorBoundary'

const RESIZE_EDGES: ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const GRAB = 96 // how much titlebar must stay reachable when dragged near an edge

interface WindowProps { id: string; children: (state: { visible: boolean; active: boolean }) => ReactNode }

export function Window({ id, children }: WindowProps) {
  const { win, close, focus, move, minimize, maximize } = useWindow(id)
  const active = useWindowStore((s) => s.activeWindowId === id)
  const onCurrentWorkspace = useWindowStore((s) => s.currentWorkspace === s.windows[id]?.workspace)

  const { handlePointerDown: handleDragStart } = useDrag({
    // Read from the store so a fast drag never works from a stale position.
    onMove: useCallback((dx, dy) => {
      const current = useWindowStore.getState().windows[id]
      if (!current || current.maximized) return
      const stage = getStage()
      move({
        x: Math.min(stage.width - GRAB, Math.max(GRAB - current.size.width, current.position.x + dx)),
        y: Math.min(stage.height - PANEL_BOTTOM - 24, Math.max(PANEL_TOP, current.position.y + dy)),
      })
    }, [id, move]),
    onStart: focus,
  })

  const { handleResizeStart } = useResize({
    minWidth: 280,
    minHeight: 180,
    onResize: ({ position, size }) => {
      const store = useWindowStore.getState()
      store.moveWindow(id, { x: position.x, y: Math.max(PANEL_TOP, position.y) })
      store.resizeWindow(id, size)
    },
  })

  if (!win) return null
  // Hidden windows stay mounted so playback and message delivery continue.
  const visible = onCurrentWorkspace && !win.minimized

  return (
    <div
      className={`lx-window${active ? ' lx-window-active' : ''}${win.maximized ? ' lx-window-maximized' : ''}`}
      data-app={win.app}
      hidden={!visible}
      role="dialog"
      aria-label={win.title}
      style={win.maximized ? { zIndex: win.zIndex } : { left: win.position.x, top: win.position.y, width: win.size.width, height: win.size.height, zIndex: win.zIndex }}
      onPointerDownCapture={focus}
    >
      <div className="lx-titlebar" onPointerDown={handleDragStart} onDoubleClick={() => { AudioManager.windowMaximize(); maximize() }}>
        <img className="lx-titlebar-icon" src={PORTAL_ICONS[win.app as keyof typeof PORTAL_ICONS]} alt="" draggable={false} />
        <span className="lx-titlebar-title">{win.title}</span>
        <div className="lx-titlebar-buttons" onDoubleClick={(e) => e.stopPropagation()}>
          <button className="lx-wbtn lx-wbtn-min" aria-label="Minimize" title="Minimize" onPointerDown={(e) => e.stopPropagation()} onClick={() => { AudioManager.windowShade(); minimize() }} />
          <button className="lx-wbtn lx-wbtn-max" aria-label={win.maximized ? 'Restore' : 'Maximize'} title={win.maximized ? 'Restore' : 'Maximize'} onPointerDown={(e) => e.stopPropagation()} onClick={() => { AudioManager.windowMaximize(); maximize() }} />
          <button className="lx-wbtn lx-wbtn-close" aria-label="Close" title="Close" onPointerDown={(e) => e.stopPropagation()} onClick={() => { AudioManager.windowClose(); close() }} />
        </div>
      </div>
      <div className="lx-window-body">
        <AppErrorBoundary appName={win.title} onClose={close}>
          {children({ visible, active })}
        </AppErrorBoundary>
      </div>
      {!win.maximized && RESIZE_EDGES.map((edge) => (
        <div key={edge} className={`lx-resize lx-resize-${edge}`} onPointerDown={handleResizeStart(edge, { position: win.position, size: win.size })} />
      ))}
    </div>
  )
}
