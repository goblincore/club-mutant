import { create } from 'zustand'
import type { WindowState } from '../types'

// Heights of the top bar and the bottom front panel; windows live between them.
export const PANEL_TOP = 28
export const PANEL_BOTTOM = 60
export const WORKSPACE_COUNT = 4

// The area windows may occupy: the viewport between the top and bottom panels.
function workArea() {
  const width = typeof window === 'undefined' ? 1280 : window.innerWidth
  const height = typeof window === 'undefined' ? 800 : window.innerHeight
  return { width, height: height - PANEL_TOP - PANEL_BOTTOM }
}

const topWindow = (windows: WindowState[]) => windows.sort((a, b) => b.zIndex - a.zIndex)[0]

interface WindowStoreState {
  windows: Record<string, WindowState>
  activeWindowId: string | null
  currentWorkspace: number
  nextZIndex: number
  // Windows minimized by Show Desktop, so a second press can bring them back.
  desktopHidden: string[]

  openWindow: (app: string, opts?: Partial<Omit<WindowState, 'id' | 'app'>>) => string
  closeWindow: (id: string) => void
  focusWindow: (id: string) => void
  restoreWindow: (id: string) => void
  showDesktop: () => void
  moveWindow: (id: string, pos: { x: number; y: number }) => void
  resizeWindow: (id: string, size: { width: number; height: number }) => void
  minimizeWindow: (id: string) => void
  maximizeWindow: (id: string) => void
  switchWorkspace: (n: number) => void
  setWindowProps: (id: string, props: Record<string, unknown>) => void
}

export const useWindowStore = create<WindowStoreState>((set, get) => ({
  windows: {},
  activeWindowId: null,
  currentWorkspace: 0,
  nextZIndex: 100,
  desktopHidden: [],

  openWindow: (app, opts = {}) => {
    const id = crypto.randomUUID()
    const { nextZIndex, currentWorkspace, windows } = get()
    const area = workArea()
    const size = {
      width: Math.min(opts.size?.width ?? 800, area.width - 16),
      height: Math.min(opts.size?.height ?? 600, area.height - 16),
    }
    const cascade = Object.keys(windows).length % 8
    const newWindow: WindowState = {
      id,
      app,
      title: opts.title ?? app,
      position: opts.position ?? {
        x: Math.max(8, Math.min(48 + cascade * 28, area.width - size.width - 8)),
        y: PANEL_TOP + Math.max(8, Math.min(24 + cascade * 28, area.height - size.height - 8)),
      },
      size,
      zIndex: nextZIndex,
      minimized: opts.minimized ?? false,
      maximized: opts.maximized ?? false,
      workspace: opts.workspace ?? currentWorkspace,
      props: opts.props,
    }
    set((state) => ({
      windows: { ...state.windows, [id]: newWindow },
      activeWindowId: id,
      nextZIndex: state.nextZIndex + 1,
    }))
    return id
  },

  closeWindow: (id) => {
    set((state) => {
      const { [id]: closed, ...rest } = state.windows
      if (!closed) return {}
      // Hand focus to the next window up in the same workspace.
      const next = state.activeWindowId === id
        ? topWindow(Object.values(rest).filter((w) => w.workspace === closed.workspace && !w.minimized))
        : undefined
      return {
        windows: rest,
        activeWindowId: state.activeWindowId === id ? next?.id ?? null : state.activeWindowId,
        desktopHidden: state.desktopHidden.filter((hidden) => hidden !== id),
      }
    })
  },

  focusWindow: (id) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      if (state.activeWindowId === id && win.zIndex === state.nextZIndex - 1) return {}
      return {
        windows: { ...state.windows, [id]: { ...win, zIndex: state.nextZIndex } },
        activeWindowId: id,
        nextZIndex: state.nextZIndex + 1,
      }
    })
  },

  // Bring a window forward from anywhere: its workspace, minimized, or behind others.
  restoreWindow: (id) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      return {
        currentWorkspace: win.workspace,
        windows: { ...state.windows, [id]: { ...win, minimized: false, zIndex: state.nextZIndex } },
        activeWindowId: id,
        nextZIndex: state.nextZIndex + 1,
        desktopHidden: [],
      }
    })
  },

  showDesktop: () => {
    set((state) => {
      const here = Object.values(state.windows).filter((w) => w.workspace === state.currentWorkspace)
      const open = here.filter((w) => !w.minimized)
      const windows = { ...state.windows }
      if (open.length) {
        open.forEach((w) => { windows[w.id] = { ...w, minimized: true } })
        return { windows, activeWindowId: null, desktopHidden: open.map((w) => w.id) }
      }
      const back = state.desktopHidden.filter((id) => windows[id]?.workspace === state.currentWorkspace)
      if (!back.length) return {}
      back.forEach((id) => { windows[id] = { ...windows[id], minimized: false } })
      return { windows, activeWindowId: topWindow(back.map((id) => windows[id])).id, desktopHidden: [] }
    })
  },

  moveWindow: (id, pos) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      return { windows: { ...state.windows, [id]: { ...win, position: pos } } }
    })
  },

  resizeWindow: (id, size) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      return { windows: { ...state.windows, [id]: { ...win, size } } }
    })
  },

  minimizeWindow: (id) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      const next = state.activeWindowId === id
        ? topWindow(Object.values(state.windows).filter((w) => w.id !== id && w.workspace === win.workspace && !w.minimized))
        : undefined
      return {
        windows: { ...state.windows, [id]: { ...win, minimized: true } },
        activeWindowId: state.activeWindowId === id ? next?.id ?? null : state.activeWindowId,
      }
    })
  },

  maximizeWindow: (id) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      return { windows: { ...state.windows, [id]: { ...win, maximized: !win.maximized } } }
    })
  },

  switchWorkspace: (n) => {
    set((state) => ({
      currentWorkspace: n,
      activeWindowId: topWindow(Object.values(state.windows).filter((w) => w.workspace === n && !w.minimized))?.id ?? null,
      desktopHidden: [],
    }))
  },

  setWindowProps: (id, props) => {
    set((state) => {
      const win = state.windows[id]
      if (!win) return {}
      return { windows: { ...state.windows, [id]: { ...win, props: { ...win.props, ...props } } } }
    })
  },
}))
