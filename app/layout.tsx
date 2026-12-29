import type { ReactNode } from "react"
import "@fontsource/barlow/latin-900-italic.css"
import "@fontsource-variable/dm-sans"
import "./styles.css"
import "./forms.css"
import "./ui.css"
import "./goals.css"
import "./shortcut.css"
import "./focus.css"
import "./bests.css"
import "./workout-rows.css"

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <title>GymHack · 健身日志</title>
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        <meta name="theme-color" content="#f8f7f0" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="GymHack" />
        <meta name="format-detection" content="telephone=no" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=14" />
        <link rel="icon" type="image/png" href="/icon-192.png?v=14" />
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>{children}</body>
    </html>
  )
}
