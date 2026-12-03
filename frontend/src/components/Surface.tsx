import type { ComponentProps } from 'react'

type Props = ComponentProps<'div'> & {
  /** The element that says what the sheet is. */
  as?: 'div' | 'article' | 'section' | 'figure'
}

/**
 * A sheet of paper lying on the page: Sheet, `md` radius, the `sheet` shadow
 * in light and a Rule border in dark.
 */
export default function Surface({ as: Element = 'div', className = '', ...props }: Props) {
  return (
    <Element
      className={`rounded-md border border-sheet-edge bg-sheet p-6 shadow-sheet ${className}`}
      {...props}
    />
  )
}
