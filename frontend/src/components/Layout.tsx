import { useLayoutEffect, useRef, type RefObject } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

/**
 * The layout every page renders in (see routes.tsx): skip link, header, main
 * and footer. The page itself fills `<main>`.
 */
export default function Layout() {
  const main = useRef<HTMLElement>(null)
  useStartNewPageAtMain(main)

  return (
    <div className="flex min-h-dvh flex-col">
      {/* First in tab order. Parked above the page until it has focus. */}
      <a
        href="#main"
        className="absolute start-4 top-2 z-10 inline-flex min-h-12 -translate-y-24 items-center rounded-sm border border-rule bg-sheet px-4 text-small font-bold focus:translate-y-0"
      >
        Skip to content
      </a>
      <SiteHeader />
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
 * reader that the page changed. Back and Forward are left to the browser.
 */
function useStartNewPageAtMain(main: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const navigation = useNavigationType()
  const shown = useRef(pathname)

  useLayoutEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    if (navigation === 'POP') return
    document.documentElement.scrollTop = 0
    main.current?.focus({ preventScroll: true })
  }, [main, pathname, navigation])
}
