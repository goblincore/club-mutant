import { useSettingsStore, type Theme, type Wallpaper } from '../../stores/settingsStore'
import liquidPreview from '../../assets/liquid-signal.jpg?url'

const THEMES: { id: Theme; name: string }[] = [{ id: 'dark', name: 'Dark' }, { id: 'light', name: 'Light' }]

const WALLPAPERS: { id: Wallpaper; name: string; note: string }[] = [
  { id: 'liquid', name: 'Liquid signal', note: 'Animated green glass' },
  { id: 'vortex', name: 'Green vortex', note: 'Swirling galaxy' },
  { id: 'clouds', name: 'Fluffy clouds', note: 'A calm, light sky' },
  { id: 'blue', name: 'Plain blue', note: 'Quiet and flat' },
]

export function DesktopSettings() {
  const wallpaper = useSettingsStore((s) => s.wallpaper)
  const theme = useSettingsStore((s) => s.theme)
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  const crt = useSettingsStore((s) => s.crt)
  return <div className="lx-settings">
    <fieldset>
      <legend>Appearance</legend>
      <div className="lx-themes" role="radiogroup" aria-label="Appearance">
        {THEMES.map(({ id, name }) =>
          <button key={id} type="button" role="radio" aria-checked={theme === id} className="lx-theme-choice" data-theme-option={id} onClick={() => useSettingsStore.getState().setTheme(id)}>{name}</button>)}
      </div>
    </fieldset>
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
      <legend>Screen</legend>
      <label className="lx-check"><input type="checkbox" checked={crt} onChange={(e) => useSettingsStore.getState().setCrt(e.target.checked)} /> Soft look (slight blur and glow)</label>
    </fieldset>
    <fieldset>
      <legend>Sound</legend>
      <label className="lx-check"><input type="checkbox" checked={soundEnabled} onChange={(e) => useSettingsStore.getState().setSoundEnabled(e.target.checked)} /> Interface sounds</label>
    </fieldset>
  </div>
}
