import { useEffect, useRef, useState } from 'react'
import { useWindowStore } from '../stores/windowStore'
import { useSettingsStore } from '../stores/settingsStore'
import { onlineFriendCount, useMessengerStore } from '../stores/messengerStore'
import { PORTAL_APPS, openPortalApp } from '../lib/portalApps'
import { PORTAL_ICONS } from '../lib/socialIcons'
import { useKonpyuuTA } from '../context/KonpyuuTAContext'

function useClock() {
  const format = () => new Date().toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })
  const [time, setTime] = useState(format)
  useEffect(() => {
    const interval = setInterval(() => setTime(format()), 10000)
    return () => clearInterval(interval)
  }, [])
  return time
}

const GROUPS = ['Internet', 'System', 'Help'] as const

function ApplicationsMenu({ onShutdown }: { onShutdown: () => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  return <div className="lx-menu-root" ref={root}>
    <button ref={button} className="lx-panel-btn lx-apps-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor" opacity=".25" /><path d="M4 5h8M4 8h8M4 11h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      Applications
    </button>
    {open && <div className="lx-menu" role="menu" aria-label="Applications">
      {GROUPS.map((group) => <div key={group} role="group" aria-label={group}>
        <div className="lx-menu-heading">{group}</div>
        {PORTAL_APPS.filter((entry) => entry.group === group).map(({ app, name }) =>
          <button key={app} role="menuitem" className="lx-menu-item" onClick={() => { setOpen(false); openPortalApp(app) }}>
            <img src={PORTAL_ICONS[app]} alt="" draggable={false} />{name}
          </button>)}
      </div>)}
      <div className="lx-menu-sep" role="separator" />
      <button role="menuitem" className="lx-menu-item" onClick={() => { setOpen(false); onShutdown() }}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v6M4.5 4.5a5 5 0 1 0 7 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        Log out — return to the club
      </button>
    </div>}
  </div>
}

function WindowList() {
  const windows = useWindowStore((s) => s.windows)
  const workspace = useWindowStore((s) => s.currentWorkspace)
  const activeId = useWindowStore((s) => s.activeWindowId)
  const mine = Object.values(windows).filter((w) => w.workspace === workspace)
  return <div className="lx-tasks" role="toolbar" aria-label="Open windows">
    {mine.map((w) => {
      const active = w.id === activeId && !w.minimized
      return <button key={w.id} className="lx-task" data-active={active || undefined} data-minimized={w.minimized || undefined} aria-pressed={active} title={w.title}
        onClick={() => {
          const store = useWindowStore.getState()
          // The usual taskbar behaviour: raise it, or minimize if it is already on top.
          if (active) store.minimizeWindow(w.id)
          else store.restoreWindow(w.id)
        }}>
        <img src={PORTAL_ICONS[w.app as keyof typeof PORTAL_ICONS]} alt="" draggable={false} /><span>{w.title}</span>
      </button>
    })}
  </div>
}

export function TopPanel({ onShutdown }: { onShutdown: () => void }) {
  const time = useClock()
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  const { userId, socialService } = useKonpyuuTA()
  const accountId = userId ?? socialService?.getCurrentUserId() ?? null
  const online = useMessengerStore((s) => s.ownerId === accountId ? onlineFriendCount(s) : null)
  return <header className="lx-panel lx-top">
    <ApplicationsMenu onShutdown={onShutdown} />
    <WindowList />
    <div className="lx-tray">
      <button className="lx-panel-btn lx-friends" data-online={online !== null && online > 0} title="Open friends list"
        aria-label={online === null ? 'Open Messenger · friend presence unavailable' : `Open Messenger · ${online} ${online === 1 ? 'friend' : 'friends'} online`}
        onClick={() => openPortalApp('messenger')}><i aria-hidden="true" />Friends <span>{online ?? '—'}</span></button>
      <button className="lx-panel-btn lx-sound" aria-label={soundEnabled ? 'Mute interface sounds' : 'Unmute interface sounds'} aria-pressed={soundEnabled} onClick={() => useSettingsStore.getState().setSoundEnabled(!soundEnabled)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M11 4 5 9H2v6h3l6 5Z" />{soundEnabled ? <path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" /> : <path d="m16 9 6 6m0-6-6 6" />}</svg>
      </button>
      <time className="lx-clock">{time}</time>
    </div>
  </header>
}
