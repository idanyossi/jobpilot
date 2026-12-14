import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

/**
 * The layout every page renders in (see routes.tsx): skip link, header, main
 * and footer. The page itself fills `<main>`.
 */
export default function Layout({ header = <SiteHeader /> }: { header?: ReactNode }) {
  const main = useRef<HTMLElement>(null)
  useScrollAndFocusAfterNavigation(main)

  return (
    <div className="flex min-h-dvh flex-col">
      {/* First in tab order. Parked above the page until it has focus. */}
      {/* English and left to right on every page, like the header and footer. */}
      <a
        href="#main"
        lang="en"
        dir="ltr"
        className="absolute start-4 top-2 z-10 inline-flex min-h-12 -translate-y-24 items-center rounded-sm border border-rule bg-sheet px-4 text-small font-bold focus:translate-y-0"
      >
        Skip to content
      </a>
      {/* Where "Back to top" goes. It can take focus, so the keyboard moves up
          with the page instead of staying on the footer link. */}
      <div id="top" tabIndex={-1} className="focus-visible:-outline-offset-2">
        {header}
      </div>
      <main id="main" ref={main} tabIndex={-1} className="flex-1 focus-visible:-outline-offset-2">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}

/**
 * A full page load starts at the top with nothing focused; a client-side
 * navigation would keep the old scroll position and focus. So after following
 * a link, scroll to the top and focus `<main>`, which also tells a screen
 * reader that the page changed. A link to the page already shown does the same.
 * A link to a section (`/#how-it-works`) goes to that section instead, as does
 * opening such a URL. Back and Forward are left to the browser.
 */
function useScrollAndFocusAfterNavigation(main: RefObject<HTMLElement | null>) {
  const { pathname, hash, key } = useLocation()
  const navigation = useNavigationType()
  const shown = useRef<{ pathname: string; key: string }>(null)

  useLayoutEffect(() => {
    const previous = shown.current
    if (previous?.key === key) return
    shown.current = { pathname, key }
    // The first page load counts as "POP", but nothing has scrolled it to the
    // section yet: the section didn't exist until React rendered it.
    if (previous && navigation === 'POP') return

    const section = hash && document.getElementById(hash.slice(1))
    if (section) {
      // Not in jsdom, hence the `?.`.
      section.scrollIntoView?.()
      section.focus({ preventScroll: true })
    } else if (previous) {
      document.documentElement.scrollTop = 0
      main.current?.focus({ preventScroll: true })
    }
  }, [main, pathname, hash, key, navigation])
}
