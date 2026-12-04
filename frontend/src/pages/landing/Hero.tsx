import { ButtonLink } from '../../components/Button'
import Container from '../../components/Container'
import TextLink from '../../components/TextLink'

export default function Hero() {
  return (
    // Less space below than other sections, so the demo band starts within the
    // first desktop screen.
    <Container className="py-8 md:py-12">
      <h1 className="max-w-headline lg:text-wrap">Know why a job fits you, line by line.</h1>
      <p className="mt-6 max-w-lead text-lead">
        JobPilot reads your experience and every job posting you save, scores how well each one
        fits, and shows the lines of your experience behind the score.
      </p>
      <div className="mt-8 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-6">
        <ButtonLink to="/signup">Sign up</ButtonLink>
        <TextLink to="/#demo" variant="standalone">
          Try the demo
        </TextLink>
      </div>
      <p className="mt-2 text-caption text-graphite">Accounts open soon.</p>
    </Container>
  )
}
