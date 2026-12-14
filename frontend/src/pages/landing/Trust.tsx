import Section from './Section'

// Every claim here must stay true: change it in the same PR as the product.
const STATEMENTS = [
  {
    heading: 'Your own AI key, encrypted',
    text: 'JobPilot runs on an API key you bring from the AI provider you choose. It’s encrypted before it’s stored and used only for your requests.',
  },
  {
    heading: 'Gmail, read-only',
    text: 'JobPilot asks for read-only access to find replies about your applications. It can’t send, delete or change your email.',
  },
  {
    heading: 'Nothing invented',
    text: 'Every match reason and tailored bullet must cite your experience. If there’s no line to point to, JobPilot doesn’t say it.',
  },
]

export default function Trust() {
  return (
    <Section id="trust" heading="Your data stays yours">
      {/* One divider across the columns; on a phone, one above each statement. */}
      <div className="mt-6 grid gap-8 md:grid-cols-3 md:border-t md:border-rule md:pt-6">
        {STATEMENTS.map(({ heading, text }) => (
          <div key={heading} className="border-t border-rule pt-6 md:border-t-0 md:pt-0">
            <h3>{heading}</h3>
            <p className="mt-2">{text}</p>
          </div>
        ))}
      </div>
      <p className="mt-8 text-graphite">
        This site runs no analytics. Its only cookie keeps you logged in.
      </p>
    </Section>
  )
}
