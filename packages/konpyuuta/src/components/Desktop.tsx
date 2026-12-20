import { useState } from 'react'
import { PORTAL_APPS } from '../lib/portalApps'
import { useSettingsStore } from '../stores/settingsStore'
import { DesktopIcon } from './DesktopIcon'
import { Wallpaper } from './Wallpaper'
import { VortexWallpaper } from './VortexWallpaper'
import { CloudsWallpaper } from './CloudsWallpaper'

// Wallpaper plus the launcher icons. Clicking empty desktop clears the selection.
export function Desktop() {
  const [selected, setSelected] = useState<string | null>(null)
  const wallpaper = useSettingsStore((s) => s.wallpaper)
  return (
    <div className="lx-desktop-surface" data-wallpaper={wallpaper} onPointerDown={() => setSelected(null)}>
      {wallpaper === 'liquid' && <Wallpaper />}
      {wallpaper === 'vortex' && <VortexWallpaper />}
      {wallpaper === 'clouds' && <CloudsWallpaper />}
      <div className="lx-icons">
        {PORTAL_APPS.map(({ app, name }) => (
          <DesktopIcon key={app} app={app} label={name} selected={selected === app} onSelect={() => setSelected(app)} />
        ))}
      </div>
    </div>
  )
}
