import Section from './Section'

/**
 * Where the interactive demo goes (ticket #30): it replaces the dashed box
 * and adds the approved intro and notes (docs/design/README.md, "Demo").
 */
export default function DemoSlot() {
  return (
    <Section id="demo" className="border-t border-rule bg-desk" heading="Try it on a sample resume">
      <p className="mt-6 rounded-sm border border-dashed border-rule px-4 py-12 text-graphite">
        The demo isn’t built yet.
      </p>
    </Section>
  )
}
