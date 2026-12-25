import type { ReactNode } from 'react'
import Container from '../../components/Container'
import Page from '../../components/Page'
import { PenStroke } from '../../components/PenMarks'

type Props = {
  heading: string
  /** Goes above the heading, such as a link back to the list. */
  before?: ReactNode
  children: ReactNode
}

/** A page of the signed-in app: its heading with the pen stroke, then its content. */
export default function AppPage({ heading, before, children }: Props) {
  return (
    <Page title={`${heading} – JobPilot`}>
      <Container className="py-16">
        {before}
        {/* As wide as its words, so the stroke underlines just them; a long
            title (a document's) breaks anywhere rather than overflow. */}
        <h1 className="w-fit max-w-full wrap-anywhere">
          {heading}
          <PenStroke className="h-3 w-full" />
        </h1>
        {children}
      </Container>
    </Page>
  )
}
