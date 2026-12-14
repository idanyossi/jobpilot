import type { ReactNode } from 'react'
import Container from '../../components/Container'
import Page from '../../components/Page'
import { PenStroke } from '../../components/PenMarks'

/** A page of the signed-in app: its heading with the pen stroke, then its content. */
export default function AppPage({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Page title={`${heading} – JobPilot`}>
      <Container className="py-16">
        <h1 className="w-fit">
          {heading}
          <PenStroke className="h-3 w-full" />
        </h1>
        {children}
      </Container>
    </Page>
  )
}
