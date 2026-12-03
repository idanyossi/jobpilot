import { useLayoutEffect, type ReactNode } from 'react'

type Props = {
  /** The document title (the browser tab text). */
  title: string
  /** Language of the page's content, e.g. "he". */
  lang?: string
  /** Text direction of the page's content. */
  dir?: 'ltr' | 'rtl'
  children: ReactNode
}

/**
 * Every route renders one Page, inside the `<main>` of the shared Layout. It
 * sets the document title, `lang` and `dir`.
 * All three are written on every page, so nothing leaks from the previous one.
 */
export default function Page({ title, lang = 'en', dir = 'ltr', children }: Props) {
  useLayoutEffect(() => {
    document.title = title
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  }, [title, lang, dir])

  return <>{children}</>
}
