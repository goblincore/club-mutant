import '../styles/liquid.css'
import '../styles/desktop.css'
import '../styles/guestbook.css'
import '../styles/buddy.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useKonpyuuTA } from '../context/KonpyuuTAContext'
import { openPortalApp } from '../lib/portalApps'
import { useWindowStore } from '../stores/windowStore'
import { useMessengerStore } from '../stores/messengerStore'
import { useSettingsStore } from '../stores/settingsStore'
import { Desktop } from './Desktop'
import { TopPanel } from './TopPanel'
import { BottomPanel } from './BottomPanel'
import { Window } from './Window'
import { NotificationPopup } from './NotificationPopup'
import { AppRouter } from './AppRouter'
import { Messenger } from './apps/Messenger'
import { AnimatedSwordCursor } from './AnimatedSwordCursor'
import { AudioManager } from '../lib/audioManager'
import { BootSequence } from './BootSequence'
import { getStage, updateStage } from '../lib/stage'

interface KonpyuuTADesktopProps { onShutdown: () => void }

export function KonpyuuTADesktop({ onShutdown }: KonpyuuTADesktopProps) {
  const [booting, setBooting] = useState(true)
  const [stage, setStage] = useState(getStage)
  useEffect(() => {
    const resize = () => setStage({ ...updateStage() })
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const finishBoot = useCallback(() => setBooting(false), [])
  const windows = useWindowStore((s) => s.windows)
  const ids = Object.keys(windows)
  const theme = useSettingsStore((s) => s.theme)
  const crt = useSettingsStore((s) => s.crt)
  const wallpaper = useSettingsStore((s) => s.wallpaper)
  const hasMessenger = Object.values(windows).some((w) => w.app === 'messenger')

  // One chime per newly opened window.
  const [known] = useState(() => new Set<string>())
  useEffect(() => {
    let fresh = false
    ids.forEach((id) => { if (!known.has(id)) { known.add(id); fresh = true } })
    if (fresh && !booting) AudioManager.windowOpen()
  }, [ids.join(','), booting])

  // Signed-in visitors get their buddy list straight away, docked on the right, once per visit.
  const { userId, socialService } = useKonpyuuTA()
  const signedIn = !!(userId || socialService?.getCurrentUserId())
  const greeted = useRef(false)
  useEffect(() => {
    if (booting || !signedIn || greeted.current) return
    greeted.current = true
    if (!Object.values(useWindowStore.getState().windows).some((w) => w.app === 'messenger')) openPortalApp('messenger')
  }, [booting, signedIn])

  // Land on the buddy list each visit.
  useEffect(() => { useMessengerStore.getState().setActiveConversation(null) }, [])

  return <div className="cde-root liquid-signal lx-desktop" data-theme={theme} data-wallpaper={wallpaper}>
    <div className="lx-stage" style={{ width: stage.width, height: stage.height, transform: `scale(${stage.scale})` }}>
    {!booting && <>
      <Desktop />
      <TopPanel onShutdown={onShutdown} />
      {Object.values(windows).map((win) => (
        <Window key={win.id} id={win.id}>
          {({ visible, active }) => <AppRouter windowId={win.id} app={win.app} props={win.props} visible={visible} active={active} />}
        </Window>
      ))}
      <BottomPanel />
      {/* Messenger keeps receiving messages and presence while its window is closed. */}
      {!hasMessenger && <Messenger isOpen={false} focused={false} compact />}
    </>}
    {booting && <BootSequence onComplete={finishBoot} />}
    <NotificationPopup />
    </div>
    {crt && <div className="lx-crt" aria-hidden="true" style={{ ['--crt-pitch' as string]: `${Math.max(2, Math.round(1.5 * stage.scale * 2) / 2 * 2)}px` }} />}
    <AnimatedSwordCursor />
  </div>
}
