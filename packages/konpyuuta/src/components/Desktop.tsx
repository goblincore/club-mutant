import { useState } from 'react'
import { PORTAL_APPS } from '../lib/portalApps'
import { DesktopIcon } from './DesktopIcon'

// Wallpaper plus the launcher icons. Clicking empty desktop clears the selection.
export function Desktop() {
  const [selected, setSelected] = useState<string | null>(null)
  return (
    <div className="lx-desktop-surface" onPointerDown={() => setSelected(null)}>
      <div className="lx-icons">
        {PORTAL_APPS.map(({ app, name }) => (
          <DesktopIcon key={app} app={app} label={name} selected={selected === app} onSelect={() => setSelected(app)} />
        ))}
      </div>
    </div>
  )
}
