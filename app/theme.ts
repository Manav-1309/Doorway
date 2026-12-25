export const themeKey = 'first48.theme'

// Resolve a saved override before the browser paints. CSS handles System directly.
export const initializeTheme = `
try {
  const theme = localStorage.getItem('${themeKey}')
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
} catch {}
`
