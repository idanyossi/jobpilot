import type { ComponentProps } from 'react'
import { Link } from 'react-router'

type Variant = {
  /**
   * `inline` (default) sits in running text. `standalone` is a link on its own
   * (a nav or footer row): it gets a 48 px tall tap target.
   */
  variant?: 'inline' | 'standalone'
}

/** Pass `to` for a page of this app, or `href` for anywhere else (or an anchor). */
type Props = Variant & (ComponentProps<typeof Link> | (ComponentProps<'a'> & { to?: never }))

/** A text link: Pen and always underlined (the base style of every `<a>`). */
export default function TextLink({ variant = 'inline', className = '', ...props }: Props) {
  const classes =
    variant === 'standalone' ? `inline-flex min-h-12 items-center gap-1 ${className}` : className

  return props.to === undefined ? (
    <a className={classes} {...props} />
  ) : (
    <Link className={classes} {...props} />
  )
}
