import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Palette {
  name: string
  background: string
  foreground: string
  highlight: string
  shadow: string
  titlebar: string
  titlebarText: string
}

export type Theme = 'dark' | 'light'
export type Wallpaper = 'liquid' | 'vortex' | 'clouds' | 'blue'

interface SettingsStoreState {
  palette: Palette
  fontFamily: string
  fontSize: number
  soundEnabled: boolean
  cursorStyle: string
  fontPreset: string
  wallpaper: Wallpaper
  theme: Theme
  crt: boolean

  setPalette: (palette: Palette) => void
  setFontFamily: (family: string) => void
  setFontSize: (size: number) => void
  setSoundEnabled: (enabled: boolean) => void
  setCursorStyle: (style: string) => void
  setFontPreset: (key: string) => void
  setWallpaper: (wallpaper: Wallpaper) => void
  setTheme: (theme: Theme) => void
  setCrt: (crt: boolean) => void
}

// Default palette derived from the first entry in cde_palettes.json ("Africa").
// colors[0] = titlebar/accent color, colors[1] = window/background color.
// Foreground is auto-derived as readable text over the background.
const DEFAULT_PALETTE: Palette = {
  name: 'Africa',
  background: '#5a6c81',
  foreground: '#ffffff',
  highlight: '#7a8ca1',
  shadow: '#3a4c61',
  titlebar: '#d5a118',
  titlebarText: '#000000',
}

export const useSettingsStore = create<SettingsStoreState>()(
  persist(
    (set) => ({
      palette: DEFAULT_PALETTE,
      fontFamily: 'Terminus, monospace',
      fontSize: 13,
      soundEnabled: true,
      cursorStyle: 'default',
      fontPreset: '__default__',
      wallpaper: 'clouds',
      theme: 'light',
      crt: true,

      setPalette: (palette) => set({ palette }),
      setFontFamily: (family) => set({ fontFamily: family }),
      setFontSize: (size) => set({ fontSize: size }),
      setSoundEnabled: (enabled) => set({ soundEnabled: enabled }),
      setCursorStyle: (style) => set({ cursorStyle: style }),
      setFontPreset: (key) => set({ fontPreset: key }),
      setWallpaper: (wallpaper) => set({ wallpaper }),
      setTheme: (theme) => set({ theme }),
      setCrt: (crt) => set({ crt }),
    }),
    {
      name: 'konpyuuta-settings',
    }
  )
)
