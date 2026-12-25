import type { Page } from '@playwright/test'

// The browser checks run against the Vite dev server alone, with no Go API
// behind it (the full-stack test comes with #54). So every /api request is
// answered here, never by whatever happens to listen on the proxy's port.

type Options = {
  /** Who the API says is signed in; nobody by default. */
  signedInAs?: string
  /** What signup and login answer: refused (as a wrong password) by default, or over the limit. */
  auth?: 'refuse' | 'accept' | 'limit'
}

// The signed-in reader's one Experience document (made up), at the id the
// route list uses (./routes.ts). Long enough to check wrapping and reflow, with
// a line in each status, so the checks see every mark, a reason and the retry.
const SECTION = 'Kettleby Freight — Senior Backend Engineer, 2023–present'
const STATUSES = [
  { status: 'embedded' },
  {
    status: 'failed',
    failure:
      'The model that processes your lines didn’t answer as expected. Try again in a few minutes.',
  },
  { status: 'pending' },
]
const LINES = [
  [
    SECTION,
    'Cut checkout API latency from 900 ms to 180 ms with query indexes and a read-through cache.',
  ],
  [SECTION, 'Led a team of 4 engineers through the move from a monolith to six Go services.'],
  ['Skills', 'Go, PostgreSQL, Kafka, Docker, Kubernetes'],
].map(([section, text], position) => ({
  id: 100 + position,
  position,
  section,
  text,
  ...STATUSES[position],
}))
const SUMMARY = {
  id: 1,
  title: 'Resume, backend roles',
  kind: 'resume',
  createdAt: '2026-12-03T12:00:00Z',
  updatedAt: '2026-12-03T12:00:00Z',
  lineCount: LINES.length,
  lineStatus: { pending: 1, embedded: 1, failed: 1 },
}
const DOCUMENT = {
  ...SUMMARY,
  text: `## ${SECTION}\n- ${LINES[0].text}\n- ${LINES[1].text}\n\n## Skills\n${LINES[2].text}\n`,
  lines: LINES,
}

// What a search finds: a line many documents share, and one with no heading and
// a long unbroken word, to check wrapping.
const RESULTS = [
  {
    ...{ id: 101, section: SECTION, text: LINES[1].text, similarity: 0.8731 },
    document: { id: 1, title: SUMMARY.title },
    alsoIn: [1, 2, 3, 4, 5].map((n) => ({ id: 10 + n, title: `Resume for application ${n}` })),
  },
  {
    ...{ id: 120, section: '', text: `Wrote https://example.com/${'a'.repeat(80)}` },
    similarity: 0.4,
    document: { id: 1, title: SUMMARY.title },
    alsoIn: [{ id: 11, title: 'Resume for application 1' }],
  },
]

const LONG_WORD = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'
// Posting 1's match, with everything the page can show about one (made up).
const MATCH = {
  status: 'ready',
  score: 57,
  model: 'fake',
  finishedAt: '2026-12-14T10:00:00Z',
  linesMissed: 2,
  requirements: [
    {
      text: 'PostgreSQL in production',
      mustHave: true,
      verdict: 'shown',
      reason: 'Your experience mentions PostgreSQL.',
      lines: [
        {
          id: 901,
          section: 'Kettleby Freight',
          text: 'Cut checkout API latency from 900 ms to 180 ms with PostgreSQL query indexes.',
          document: { id: 1, title: 'Resume' },
        },
        { id: 902, section: '', text: LONG_WORD, document: { id: 1, title: LONG_WORD } },
      ],
    },
    {
      text: 'ניסיון ב-Kafka',
      mustHave: false,
      verdict: 'partly_shown',
      reason: '',
      lines: [
        {
          id: 903,
          section: 'Skills',
          text: 'Go, PostgreSQL, Kafka',
          document: { id: 1, title: 'Resume' },
        },
      ],
    },
    { text: 'Redis', mustHave: true, verdict: 'shown', reason: '', lines: [] },
    { text: LONG_WORD, mustHave: true, verdict: 'not_shown', reason: '', lines: [] },
  ],
}

// The reader's saved job postings (made up), the second long enough to check
// wrapping and the line breaks: a long unbroken word, a long address, markup that
// must show as text, and a link. Posting 1 is at the id the route list uses.
const POSTING_TEXT = [
  'Kettleby Freight moves 40,000 parcels a day, and we are growing the team that bills for them.',
  '',
  'You will:',
  '- Design and run the billing services, written in Go.',
  '- Keep PostgreSQL fast as volumes grow.',
  '',
  '<b>Not bold</b> & <script>alert(1)</script>',
  `Apply at https://kettleby.example/jobs/${'a'.repeat(90)}`,
].join('\n')
const POSTINGS = [
  {
    id: 2,
    company: 'Pantry Planner',
    title: 'Frontend Developer',
    url: '',
    createdAt: '2026-12-10T12:00:00Z',
    updatedAt: '2026-12-10T12:00:00Z',
  },
  {
    id: 1,
    company: 'Kettleby Freight, the parcel company with a very long legal name Ltd.',
    title: 'Senior Backend Engineer (Billing Platform, Go and PostgreSQL), hybrid, Tel Aviv',
    url: `https://kettleby.example/jobs/${'a'.repeat(90)}`,
    createdAt: '2026-12-03T12:00:00Z',
    updatedAt: '2026-12-05T12:00:00Z',
  },
]

/** Answers the page's API calls as the Go API would. Call before `page.goto`. */
export async function fakeApi(page: Page, { signedInAs, auth = 'refuse' }: Options = {}) {
  const user = signedInAs ? { email: signedInAs } : null
  let aiKey: Record<string, unknown> = { configured: false }
  await page.route('**/api/**', (route) => {
    const { pathname } = new URL(route.request().url())
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    switch (`${route.request().method()} ${pathname}`) {
      case 'GET /api/auth/session':
        return json(200, { user })
      case 'POST /api/auth/signup':
      case 'POST /api/auth/login':
        if (auth === 'limit') {
          return route.fulfill({
            status: 429,
            headers: { 'Retry-After': '600' },
            contentType: 'application/json',
            body: JSON.stringify({
              code: 'too_many_attempts',
              error: 'Too many attempts. Try again in a few minutes.',
            }),
          })
        }
        if (auth === 'accept') {
          const { email } = route.request().postDataJSON() as { email: string }
          return json(200, { user: { email } })
        }
        return json(401, {
          code: 'invalid_credentials',
          error: 'That email and password don’t match an account. Check both and try again.',
        })
      case 'POST /api/auth/logout':
        return route.fulfill({ status: 204 })
      case 'POST /api/account/password':
      case 'POST /api/account/delete': {
        // The password "wrong" is wrong; any other is right.
        const body = route.request().postDataJSON() as Record<string, string>
        if (body.currentPassword === 'wrong' || body.password === 'wrong') {
          return json(403, {
            code: 'wrong_password',
            error: 'That isn’t your current password. Check it and try again.',
          })
        }
        return route.fulfill({ status: 204 })
      }
      case 'GET /api/account/ai-key':
        return json(200, aiKey)
      case 'PUT /api/account/ai-key': {
        // Made-up keys: one starting "bad" is refused, one starting "slow" can't be checked.
        const { key } = route.request().postDataJSON() as { key: string }
        if (key.startsWith('bad')) {
          return json(422, {
            code: 'key_rejected',
            error:
              'OpenAI didn’t accept this key. Check that you copied all of it, and that it’s still active.',
          })
        }
        if (key.startsWith('slow')) {
          return json(502, {
            code: 'provider_unavailable',
            error:
              'We couldn’t reach OpenAI to check the key, so it wasn’t saved. Try again in a moment.',
          })
        }
        aiKey = { configured: true, provider: 'openai', hint: `…${key.slice(-4)}` }
        return json(200, aiKey)
      }
      case 'DELETE /api/account/ai-key':
        aiKey = { configured: false }
        return route.fulfill({ status: 204 })
      case 'GET /api/experience/documents':
        return json(200, { documents: [SUMMARY] })
      case 'GET /api/experience/documents/1':
        return json(200, { document: DOCUMENT })
      case 'GET /api/postings':
        return json(200, { postings: POSTINGS })
      case 'GET /api/postings/1/match':
        return json(200, { match: MATCH })
      case 'GET /api/postings/1':
        return json(200, { posting: { ...POSTINGS[1], text: POSTING_TEXT } })
      case 'POST /api/experience/search': {
        const { query } = route.request().postDataJSON() as { query: string }
        if (query === 'fail') {
          return json(503, {
            code: 'embedder_failed',
            error: 'The local model isn’t running. Start it, then try again.',
          })
        }
        return json(200, { results: RESULTS })
      }
      default:
        return json(404, { code: 'not_found', error: 'No such API route in the fake.' })
    }
  })
}
