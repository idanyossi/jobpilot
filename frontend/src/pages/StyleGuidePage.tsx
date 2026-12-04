import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, ButtonLink } from '../components/Button'
import Container from '../components/Container'
import Form, { FormStatus } from '../components/Form'
import { ArrowUpIcon, MoonIcon, SunIcon } from '../components/icons'
import Page from '../components/Page'
import { PenAlert, PenArrow, PenRing, PenStroke } from '../components/PenMarks'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import Surface from '../components/Surface'
import TextField from '../components/TextField'
import TextLink from '../components/TextLink'
import ThemeToggle from '../components/ThemeToggle'
import themeCss from '../styles/theme.css?raw'
import { CONTRAST_PAIRS, contrastRatio, parseTheme } from '../styles/tokens'

// Development only (see routes.tsx). Every token is read from theme.css, so a
// token added there shows up here without editing this page.
const theme = parseTheme(themeCss)

type Scheme = 'light' | 'dark'

/** Face for each type token, from docs/design/README.md ("Type scale"). */
const TEXT_FACE: Record<string, 'serif' | 'sans'> = {
  caption: 'sans',
  small: 'sans',
  body: 'sans',
  experience: 'serif',
  lead: 'sans',
  h3: 'serif',
  h2: 'serif',
  cta: 'serif',
  h1: 'serif',
  score: 'serif',
}

const remToPx = (value: string) => {
  const rem = /^([\d.]+)rem$/.exec(value)
  return rem ? `${Number(rem[1]) * 16} px` : value
}

export default function StyleGuidePage() {
  return (
    <Page title="Style guide – JobPilot">
      <Container className="py-12">
        <h1>Style guide</h1>
        <p className="mt-4 max-w-prose text-graphite">
          Every design token from <code>src/styles/theme.css</code> and every component from{' '}
          <code>src/components/</code>, rendered in the light and the dark theme. Why each one
          exists is in <code>docs/design/</code>. This page is only in development builds.
        </p>
      </Container>
      <ThemePanel scheme="light" />
      <ThemePanel scheme="dark" />
    </Page>
  )
}

function ThemePanel({ scheme }: { scheme: Scheme }) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className={`${scheme === 'light' ? 'scheme-light' : 'scheme-dark'} border-t border-rule bg-paper text-ink`}
    >
      <Container className="py-12">
        <h2 id={headingId}>{scheme === 'light' ? 'Light theme' : 'Dark theme'}</h2>
        <Components />
        <Colours scheme={scheme} />
        <Contrast scheme={scheme} />
        <Type />
        <Spacing />
        <Radius />
        <Shadow />
        <Motion />
      </Container>
      <Layout />
    </section>
  )
}

function Components() {
  return (
    <>
      <Group title="Button">
        <div className="flex flex-wrap gap-4">
          <Button>Button (an action)</Button>
          <ButtonLink to="/signup">ButtonLink (goes to a page)</ButtonLink>
        </div>
      </Group>
      <FormSamples />
      <Group title="Text link">
        <p>
          An <TextLink to="/privacy">inline link</TextLink> sits in running text.
        </p>
        <div className="flex flex-wrap gap-6">
          <TextLink to="/terms" variant="standalone">
            A standalone link, on its own row
          </TextLink>
          <TextLink to="/terms" variant="standalone" aria-current="location">
            Marked as the current section
          </TextLink>
        </div>
        <p className="mt-2 max-w-prose text-caption text-graphite">
          Hover or Tab to the first standalone link: its underline fades, then the pen stroke draws.
        </p>
      </Group>
      <Group title="Surface">
        <div className="bg-desk p-8">
          <Surface className="max-w-prose">
            <p className="font-serif text-experience">A sheet of paper lying on the desk.</p>
            <p className="mt-2 text-caption text-graphite">
              Light: a soft shadow. Dark: a Rule border.
            </p>
          </Surface>
        </div>
      </Group>
      <Group title="Icons">
        <ul className="flex flex-wrap gap-8 text-small">
          <li className="flex items-center gap-2">
            <MoonIcon /> MoonIcon
          </li>
          <li className="flex items-center gap-2">
            <SunIcon /> SunIcon
          </li>
          <li className="flex items-center gap-2">
            <ArrowUpIcon /> ArrowUpIcon
          </li>
        </ul>
      </Group>
      <Group title="Pen marks">
        <div className="flex flex-wrap items-center gap-8">
          <span className="relative grid size-16 place-items-center">
            <PenRing className="absolute inset-0 size-full" />
            <span className="font-serif text-score lining-nums tabular-nums">86</span>
          </span>
          <span className="inline-block font-serif text-lead italic">
            Signature
            <PenStroke className="h-3 w-full" />
          </span>
          <PenArrow className="h-6 w-16" />
          <PenAlert className="size-6 text-error" />
        </div>
      </Group>
      <Group title="Theme toggle">
        <ThemeToggle />
        <p className="mt-2 max-w-prose text-caption text-graphite">
          It flips the theme of the whole page. The two panels stay light and dark in development
          whatever you choose.
        </p>
      </Group>
    </>
  )
}

function FormSamples() {
  const [sent, setSent] = useState(false)
  return (
    <>
      <Group title="Text field">
        <div className="grid max-w-note gap-6">
          <TextField label="Label" />
          <TextField label="With a hint" hint="At least 8 characters." type="password" />
          <TextField
            label="With an error"
            type="email"
            defaultValue="name@"
            error="Enter an email address like name@example.com."
          />
        </div>
      </Group>
      <Group title="Form">
        <div className="max-w-note">
          <Form aria-label="Sample form" onSubmit={() => setSent(true)}>
            <TextField label="Anything" name="anything" />
            <Button type="submit" className="justify-self-start">
              Submit the sample form
            </Button>
          </Form>
          <FormStatus>
            {sent && (
              <p className="mt-6">This text is in a FormStatus, so a screen reader announces it.</p>
            )}
          </FormStatus>
        </div>
      </Group>
    </>
  )
}

/** The header and footer of the page layout, full width as on a page. */
function Layout() {
  return (
    <>
      <Container>
        <h3>Header and footer</h3>
      </Container>
      <div className="mt-6">
        <SiteHeader />
        <SiteFooter />
      </div>
    </>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-12">
      <h3>{title}</h3>
      <div className="mt-6">{children}</div>
    </div>
  )
}

const tableClass = 'w-full border-collapse text-start text-small'
const cellClass = 'border-b border-rule py-2 pe-4 text-start align-middle'

function Colours({ scheme }: { scheme: Scheme }) {
  return (
    <Group title="Colour">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {theme.colors.map((c) => (
          <li key={c.name} className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="block size-12 shrink-0 rounded-sm border border-rule"
              style={{ backgroundColor: `var(--color-${c.name})` }}
            />
            <span className="min-w-0">
              <span className="block font-bold">{c.name}</span>
              <span className="block text-small text-graphite tabular-nums">
                {scheme === 'light' ? c.light : c.dark}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Group>
  )
}

function Contrast({ scheme }: { scheme: Scheme }) {
  const hex = (name: string) => {
    const color = theme.colors.find((c) => c.name === name)
    return color ? color[scheme] : '#000000'
  }
  return (
    <Group title="Contrast (WCAG 2.2 AA)">
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr>
              <th scope="col" className={cellClass}>
                Sample
              </th>
              <th scope="col" className={cellClass}>
                Pair
              </th>
              <th scope="col" className={cellClass}>
                Use
              </th>
              <th scope="col" className={cellClass}>
                Ratio
              </th>
            </tr>
          </thead>
          <tbody>
            {CONTRAST_PAIRS.map((p) => {
              const ratio = contrastRatio(hex(p.fg), hex(p.bg))
              return (
                <tr key={`${p.fg}-${p.bg}`}>
                  <td className={cellClass}>
                    {p.min >= 4.5 ? (
                      <span
                        className="inline-block rounded-sm px-3 py-1 font-bold"
                        style={{
                          color: `var(--color-${p.fg})`,
                          backgroundColor: `var(--color-${p.bg})`,
                        }}
                      >
                        Aa
                      </span>
                    ) : (
                      // A UI-part pair (3:1) is drawn as a border, never as text.
                      <span
                        aria-hidden="true"
                        className="inline-block h-8 w-12 rounded-sm border-3"
                        style={{
                          borderColor: `var(--color-${p.fg})`,
                          backgroundColor: `var(--color-${p.bg})`,
                        }}
                      />
                    )}
                  </td>
                  <td className={cellClass}>
                    {p.fg} on {p.bg}
                  </td>
                  <td className={cellClass}>{p.use}</td>
                  <td className={`${cellClass} tabular-nums`}>
                    {ratio.toFixed(2)} (needs {p.min})
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Group>
  )
}

function Type() {
  return (
    <Group title="Type">
      <ul className="grid gap-2 text-small">
        {theme.fonts.map((f) => (
          <li key={f.name}>
            <span className="font-bold">font-{f.name}</span>:{' '}
            <span style={{ fontFamily: `var(--font-${f.name})` }}>{f.value}</span>
          </li>
        ))}
        <li>
          <span className="font-bold">Weights</span>:{' '}
          {theme.fontWeights.map((w) => `${w.name} ${w.value}`).join(', ')}. Shipped: Alegreya 400,
          400 italic, 600, 700; Alegreya Sans 400, 700.
        </li>
      </ul>
      <p className="mt-4 font-serif text-experience italic">
        Alegreya italic: every line is real, nothing invented
      </p>
      <ul className="mt-8 grid gap-8">
        {theme.text.map((t) => {
          const style: CSSProperties = {
            fontSize: `var(--text-${t.name})`,
            lineHeight: t.lineHeight,
            letterSpacing: t.letterSpacing,
            fontWeight: t.fontWeight,
            fontFamily: `var(--font-${TEXT_FACE[t.name] ?? 'sans'})`,
          }
          return (
            <li key={t.name} className="grid gap-1">
              <span className="text-caption text-graphite">
                text-{t.name} · {remToPx(t.size)} · line height {t.lineHeight ?? 'normal'}
                {t.fontWeight && ` · weight ${t.fontWeight}`}
                {t.letterSpacing && ` · tracking ${t.letterSpacing}`} · {TEXT_FACE[t.name]}
              </span>
              <span style={style} className={t.name === 'score' ? 'lining-nums tabular-nums' : ''}>
                {t.name === 'score' ? '86' : 'Know why a job fits you, line by line.'}
              </span>
            </li>
          )
        })}
      </ul>
      <ul className="mt-8 grid gap-2 text-small">
        {theme.containers.map((c) => (
          <li key={c.name}>
            <span className="font-bold">max-w-{c.name}</span>: {c.value}
          </li>
        ))}
      </ul>
    </Group>
  )
}

function Spacing() {
  return (
    <Group title="Spacing">
      <ul className="grid gap-2">
        {theme.spacing.map((s) => (
          <li key={s.name} className="flex items-center gap-4 text-small">
            <span className="w-32 shrink-0 tabular-nums">
              {s.name} · {remToPx(s.value)}
            </span>
            <span
              aria-hidden="true"
              className="block h-4 bg-pen"
              style={{ inlineSize: `var(--spacing-${s.name})` }}
            />
          </li>
        ))}
      </ul>
    </Group>
  )
}

function Radius() {
  return (
    <Group title="Radius">
      <ul className="flex flex-wrap gap-6">
        {theme.radius.map((r) => (
          <li key={r.name} className="grid justify-items-start gap-2 text-small">
            <span
              aria-hidden="true"
              className="block size-24 border-2 border-rule bg-sheet"
              style={{ borderRadius: `var(--radius-${r.name})` }}
            />
            <span>
              rounded-{r.name} · {remToPx(r.value)}
            </span>
          </li>
        ))}
      </ul>
    </Group>
  )
}

function Shadow() {
  return (
    <Group title="Shadow">
      <div className="bg-desk p-8">
        {theme.shadows.map((s) => (
          <div
            key={s.name}
            className="max-w-prose rounded-md border border-sheet-edge bg-sheet p-6 shadow-sheet"
          >
            <p className="font-serif text-experience">shadow-{s.name}, with border-sheet-edge</p>
            <p className="mt-2 text-caption text-graphite">
              Light: a soft shadow. Dark: no shadow, a Rule border instead.
            </p>
          </div>
        ))}
      </div>
    </Group>
  )
}

function Motion() {
  const [played, setPlayed] = useState(false)
  const track = (key: string, label: string, style: CSSProperties) => (
    <li key={key} className="grid gap-1 text-small">
      <span>{label}</span>
      <span aria-hidden="true" className="block h-6 border border-rule bg-sheet">
        <span
          className="block h-full bg-highlighter transition-[inline-size]"
          style={{ inlineSize: played ? '100%' : '0%', ...style }}
        />
      </span>
    </li>
  )

  return (
    <Group title="Motion">
      <button
        type="button"
        onClick={() => setPlayed((p) => !p)}
        className="min-h-12 rounded-sm bg-pen px-4 font-bold text-paper"
      >
        {played ? 'Reset the motion samples' : 'Play the motion samples'}
      </button>
      <p className="mt-2 text-caption text-graphite">
        With reduced motion on, every duration is 0 ms and the bars jump straight to the end.
      </p>
      <ul className="mt-6 grid gap-4">
        {theme.durations
          .filter((d) => d.name !== 'stagger')
          .map((d) =>
            track(d.name, `duration-${d.name} · ${d.value} · ease-out`, {
              transitionDuration: `var(--duration-${d.name})`,
              transitionTimingFunction: 'var(--ease-out)',
            }),
          )}
        {theme.eases.map((e) =>
          track(`ease-${e.name}`, `ease-${e.name} · ${e.value} · duration-mark`, {
            transitionDuration: 'var(--duration-mark)',
            transitionTimingFunction: `var(--ease-${e.name})`,
          }),
        )}
        {[0, 1, 2].map((i) =>
          track(`stagger-${i}`, `delay-stagger × ${i} · duration-mark`, {
            transitionDuration: 'var(--duration-mark)',
            transitionTimingFunction: 'var(--ease-out)',
            transitionDelay: `calc(var(--duration-stagger) * ${i})`,
          }),
        )}
      </ul>
    </Group>
  )
}
