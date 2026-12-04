import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { PenStroke } from './PenMarks'

type Variant = {
  /**
   * `inline` (default) sits in running text. `standalone` is a link on its own
   * (a nav or footer row): it gets a 48 px tall tap target.
   */
  variant?: 'inline' | 'standalone'
}

/** Pass `to` for a page of this app, or `href` for anywhere else (or an anchor). */
type Props = Variant & (ComponentProps<typeof Link> | (ComponentProps<'a'> & { to?: never }))

/**
 * A text link, in Ink. Inline, it has a permanent Pen underline (the base style
 * of every `<a>`). Standalone, it has a Rule underline that gives way to a pen
 * stroke on hover, focus and `aria-current="location"` (.pen-link, index.css).
 */
export default function TextLink({ variant = 'inline', className = '', ...rest }: Props) {
  let props = { ...rest, className }

  if (variant === 'standalone') {
    props = {
      ...rest,
      // The `after` box widens the tap target of a short word ("Terms") past
      // 44 px without moving anything.
      className: `pen-link relative inline-flex min-h-12 items-center no-underline after:absolute after:inset-y-0 after:-inset-x-1 after:content-[''] ${className}`,
      children: (
        <span className="pen-link-text inline-flex items-center gap-1">
          {rest.children as ReactNode}
          <PenStroke className="pen-link-stroke rtl:-scale-x-100" />
        </span>
      ),
    }
  }

  return props.to === undefined ? <a {...props} /> : <Link {...props} />
}
