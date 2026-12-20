import { useSettingsStore, type Wallpaper } from '../../stores/settingsStore'
import liquidPreview from '../../assets/liquid-signal.jpg?url'

const WALLPAPERS: { id: Wallpaper; name: string; note: string }[] = [
  { id: 'liquid', name: 'Liquid signal', note: 'Animated green glass' },
  { id: 'vortex', name: 'Green vortex', note: 'Swirling galaxy' },
  { id: 'blue', name: 'Plain blue', note: 'Quiet and flat' },
]

export function DesktopSettings() {
  const wallpaper = useSettingsStore((s) => s.wallpaper)
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  return <div className="lx-settings">
    <fieldset>
      <legend>Wallpaper</legend>
      <div className="lx-wallpapers" role="radiogroup" aria-label="Wallpaper">
        {WALLPAPERS.map(({ id, name, note }) =>
          <button key={id} type="button" role="radio" aria-checked={wallpaper === id} className="lx-wallpaper-choice" onClick={() => useSettingsStore.getState().setWallpaper(id)}>
            <span className="lx-wallpaper-preview" data-wallpaper={id} style={id === 'liquid' ? { backgroundImage: `url(${liquidPreview})` } : undefined} />
            <strong>{name}</strong><small>{note}</small>
          </button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>Sound</legend>
      <label className="lx-check"><input type="checkbox" checked={soundEnabled} onChange={(e) => useSettingsStore.getState().setSoundEnabled(e.target.checked)} /> Interface sounds</label>
    </fieldset>
  </div>
}
