import { PORTAL_ICONS, PORTAL_ICON_LOOPS } from '../lib/socialIcons'
import { openPortalApp, type PortalAppId } from '../lib/portalApps'

interface DesktopIconProps {
  app: PortalAppId
  label: string
  selected: boolean
  onSelect: () => void
}

export function DesktopIcon({ app, label, selected, onSelect }: DesktopIconProps) {
  const open = () => openPortalApp(app)
  return (
    <button
      type="button"
      className="lx-icon"
      aria-label={`Open ${label}`}
      aria-pressed={selected}
      onPointerDown={(e) => { e.stopPropagation(); onSelect() }}
      onFocus={onSelect}
      onDoubleClick={open}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); open() } }}
    >
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet={PORTAL_ICONS[app]} />
        <source type="image/webp" srcSet={PORTAL_ICON_LOOPS[app]} />
        <img src={PORTAL_ICONS[app]} alt="" draggable={false} />
      </picture>
      <span>{label}</span>
    </button>
  )
}
