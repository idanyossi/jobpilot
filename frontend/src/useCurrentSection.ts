import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'

/** How far down the viewport the reading line sits. */
const READING_LINE = 0.4

/**
 * The id of the section the reader is in: the one of `ids` that crosses a line
 * 40% down the viewport, or null between them. Watched with
 * IntersectionObserver, never on scroll. `ids` must not change between renders.
 */
export function useCurrentSection(ids: readonly string[]): string | null {
  const { pathname } = useLocation()
  const [current, setCurrent] = useState<string | null>(null)

  useEffect(() => {
    const sections = ids.flatMap((id) => document.getElementById(id) ?? [])
    // Not in jsdom, hence the check.
    if (sections.length === 0 || typeof IntersectionObserver === 'undefined') return

    let observer: IntersectionObserver
    const watch = () => {
      observer?.disconnect()
      const crossing = new Set<string>()
      // A 1 px band at the reading line. In pixels, so it is remade on resize.
      const above = Math.round(window.innerHeight * READING_LINE)
      // Never negative: a hidden or background frame can report no height, and
      // a margin like "--1px" throws, which would blank the page.
      const below = Math.max(0, window.innerHeight - above - 1)
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) crossing.add(entry.target.id)
            else crossing.delete(entry.target.id)
          }
          setCurrent(ids.find((id) => crossing.has(id)) ?? null)
        },
        { rootMargin: `-${above}px 0px -${below}px 0px` },
      )
      sections.forEach((section) => observer.observe(section))
    }

    watch()
    window.addEventListener('resize', watch)
    return () => {
      window.removeEventListener('resize', watch)
      observer.disconnect()
      setCurrent(null)
    }
  }, [ids, pathname])

  return current
}
