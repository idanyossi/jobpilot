import type { ComponentProps } from 'react'

/** The page's content width (72rem) and gutters: 16 px, then 32 px from `md`. */
export default function Container({ className = '', ...props }: ComponentProps<'div'>) {
  return <div className={`mx-auto w-full max-w-content px-4 md:px-8 ${className}`} {...props} />
}
