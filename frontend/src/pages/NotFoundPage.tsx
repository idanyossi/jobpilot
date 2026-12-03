import { ButtonLink } from '../components/Button'
import Container from '../components/Container'
import Page from '../components/Page'
import { PenRing } from '../components/PenMarks'

export default function NotFoundPage() {
  return (
    <Page title="Page not found – JobPilot">
      <Container className="py-16 md:py-32">
        <p className="relative grid size-24 place-items-center">
          <PenRing className="absolute inset-0 size-full" />
          <span className="font-serif text-score lining-nums tabular-nums">404</span>
        </p>
        <h1 className="mt-8">Page not found</h1>
        <p className="mt-6 max-w-prose">
          There’s no page at this address. The link may be old, or the address mistyped.
        </p>
        <ButtonLink to="/" className="mt-8">
          Go to the home page
        </ButtonLink>
      </Container>
    </Page>
  )
}
