import TextLink from '../../components/TextLink'
import { REPO_URL } from '../../site'
import ArchitectureDiagram from './ArchitectureDiagram'
import Section from './Section'

// No version numbers, so it doesn't go stale while the app is built.
const STACK = [
  'Go with chi and pgx',
  'Postgres with pgvector',
  'React and TypeScript, built with Vite',
  'Tailwind CSS, no UI component libraries',
  'Vitest, Playwright and axe for testing',
]

export default function HowItsBuilt() {
  return (
    <Section id="how-its-built" heading="How it’s built">
      <p className="mt-4 max-w-prose">
        For engineers reviewing the project. A Go API and a background worker share one Postgres
        database with pgvector, so one query can find the parts of your experience closest to a job
        posting. The React frontend uses no UI component libraries.
      </p>
      <div className="mt-8 grid gap-8 lg:grid-cols-11 lg:gap-12">
        <ArchitectureDiagram className="lg:col-span-7" />
        <div className="lg:col-span-4">
          <p id="stack-label" className="font-bold">
            Stack
          </p>
          <ul aria-labelledby="stack-label" className="mt-2 list-disc ps-6">
            {STACK.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <TextLink href={REPO_URL} variant="standalone" className="mt-4">
            Read the source on GitHub
          </TextLink>
        </div>
      </div>
    </Section>
  )
}
