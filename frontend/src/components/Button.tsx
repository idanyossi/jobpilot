import type { ComponentProps } from 'react'
import { Link } from 'react-router'

/*
 * The primary button, the one button style of the design: Paper on Pen, Ink on
 * hover. 48 px tall, so it's a comfortable tap target.
 */
const primary =
  'inline-flex min-h-12 items-center justify-center rounded-sm bg-pen px-4 text-small font-bold text-paper no-underline transition-colors hover:bg-ink'

/** For an action on this page. `type` is "button" unless you say "submit". */
export function Button({ type = 'button', className = '', ...props }: ComponentProps<'button'>) {
  return <button type={type} className={`${primary} cursor-pointer ${className}`} {...props} />
}

/** Looks like Button, but goes to another page, so it is a real link. */
export function ButtonLink({ className = '', ...props }: ComponentProps<typeof Link>) {
  return <Link className={`${primary} ${className}`} {...props} />
}
