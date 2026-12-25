'use client'

import { useSyncExternalStore } from 'react'
import { SunMoon } from 'lucide-react'
import { themeKey } from './theme'

type Theme = 'light' | 'dark' | 'system'
const themeChange = 'first48-theme-change'

function preference(): Theme {
  const value = document.documentElement.dataset.theme
  return value === 'light' || value === 'dark' ? value : 'system'
}

function applyTheme(theme: Theme) {
  if (theme === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  window.dispatchEvent(new Event(themeChange))
}

function saveTheme(theme: Theme) {
  try { localStorage.setItem(themeKey, theme) } catch { /* The current tab still updates. */ }
  applyTheme(theme)
}

function subscribe(listener: () => void) {
  function sync(event: StorageEvent) {
    if (event.key !== themeKey && event.key !== null) return
    const value = event.newValue
    applyTheme(value === 'light' || value === 'dark' ? value : 'system')
  }
  window.addEventListener(themeChange, listener)
  window.addEventListener('storage', sync)
  return () => {
    window.removeEventListener(themeChange, listener)
    window.removeEventListener('storage', sync)
  }
}

export function ThemeToggle() {
  function toggle() {
    const current = preference()
    const dark = current === 'dark' || (current === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
    saveTheme(dark ? 'light' : 'dark')
  }

  return <button type="button" className="icon-button" aria-label="Toggle color theme" title="Toggle color theme" onClick={toggle}>
    <SunMoon size={19} aria-hidden="true"/>
  </button>
}

export function ThemeSelect() {
  const theme = useSyncExternalStore(subscribe, preference, (): Theme => 'system')
  return <label className="stage-label theme-setting">Appearance
    <select value={theme} onChange={event=>saveTheme(event.target.value as Theme)}>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
      <option value="system">System</option>
    </select>
  </label>
}
