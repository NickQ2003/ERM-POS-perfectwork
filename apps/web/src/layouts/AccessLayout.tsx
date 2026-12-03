import type { ReactNode } from 'react'

import './access-layout.css'

export function AccessLayout({
  title,
  context,
  children,
}: {
  title: string
  context: string
  children: ReactNode
}) {
  return (
    <main className="access-layout">
      <div className="access-layout__brand">
        <span className="access-layout__mark" aria-hidden="true">
          N
        </span>
        <p className="access-layout__wordmark">NEXUS</p>
        <p>PerfectWork · Supercupos</p>
      </div>
      <section className="access-layout__content" aria-labelledby="access-title">
        <p className="eyebrow">{context}</p>
        <h1 id="access-title">{title}</h1>
        {children}
      </section>
    </main>
  )
}
