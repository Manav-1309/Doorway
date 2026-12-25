import type { Metadata } from 'next'
import { initializeTheme } from './theme'
import './style.css'

export const metadata: Metadata = {
  title: 'First48 — Job search dashboard',
  description: 'Track graduate software roles in India, find referrals, and apply within your first 48 hours.',
}

export default function Layout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:initializeTheme}}/></head>
    <body>{children}</body>
  </html>
}
