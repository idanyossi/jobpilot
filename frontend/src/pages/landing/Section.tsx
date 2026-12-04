import type { ReactNode } from 'react'
import Container from '../../components/Container'

type Props = {
  /** The anchor that in-page links jump to. */
  id: string
  /** For a full-width band: its surface and borders. */
  className?: string
  /** The section's heading. It names the region. */
  heading: ReactNode
  headingClassName?: string
  children: ReactNode
}

/**
 * One landing section: a region named by its h2, with half of the space
 * between sections above and half below (64 px on a phone, 128 px from `md`).
 * `tabIndex` lets an in-page link move focus here (see Layout).
 */
export default function Section({
  id,
  className = '',
  heading,
  headingClassName,
  children,
}: Props) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      tabIndex={-1}
      className={`focus-visible:-outline-offset-2 ${className}`}
    >
      <Container className="py-8 md:py-16">
        <h2 id={`${id}-heading`} className={headingClassName}>
          {heading}
        </h2>
        {children}
      </Container>
    </section>
  )
}
