import { formatDate } from '../experience/wording'
import { scoreWord } from '../../landing/demo/wording'
import type { Match, PostingSummary } from './postingsApi'

// The Job postings pages' shared words. A "job posting", never a "job" or a
// "listing" (GLOSSARY.md).

/** The API's limits (backend/internal/postings), checked here first. */
export const MAX_TEXT_BYTES = 100_000
export const MAX_NAME_LENGTH = 200
export const MAX_URL_LENGTH = 2000

/**
 * Whether `link` is an absolute http or https address with a host and no
 * password: the same rule the API applies. Used to check the form, and
 * again before a saved link is ever made clickable.
 */
export function isWebAddress(link: string): boolean {
  // eslint-disable-next-line no-control-regex -- finding control characters is the point
  if (/[\u0000-\u0020\u007F]/.test(link)) return false
  try {
    const url = new URL(link)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname !== '' &&
      url.username === '' &&
      url.password === ''
    )
  } catch {
    return false
  }
}

/** "kettleby.example", from a link: what the reader sees it leads to. */
export function linkHost(link: string): string {
  try {
    return new URL(link).host
  } catch {
    return link
  }
}

/** "Saved 14 December 2026", and when it was last corrected. */
export function postingDates(posting: PostingSummary): string {
  const saved = `Saved ${formatDate(posting.createdAt)}`
  // A correction always moves updatedAt; adding sets both at once.
  const corrected = Date.parse(posting.updatedAt) - Date.parse(posting.createdAt) > 1000
  return corrected ? `${saved}, corrected ${formatDate(posting.updatedAt)}` : saved
}

/** "Senior Backend Engineer at Kettleby Freight". */
export const postingName = (posting: Pick<PostingSummary, 'title' | 'company'>) =>
  `${posting.title} at ${posting.company}`

/** What a match waits for, in the reader's terms. */
export const WAITING: Record<Extract<Match, { status: 'waiting' }>['waitingFor'], string> = {
  model:
    'JobPilot is working out how well this job posting fits your experience. This can take a few minutes; you can leave this page.',
  lines: 'Your experience is still being processed. The match starts by itself when that’s done.',
  experience:
    'There’s no match yet, because you haven’t added any experience to compare this job posting with. Once you do, the match starts by itself.',
  failed_lines:
    'There’s no match yet, because none of your experience lines could be processed. Process them again, and the match starts by itself.',
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Announced when a match the reader saw in progress ends. */
export function matchNews(match: Exclude<Match, { status: 'waiting' }>): string {
  if (match.status === 'failed') return `This match couldn’t be worked out. ${match.failure}`
  if (match.score === undefined) return 'The match is ready, without a score.'
  const requirements = match.requirements ?? []
  const gaps = requirements.filter((r) => r.verdict === 'not_shown').length
  const reasons = requirements.filter((r) => r.verdict !== 'not_shown' && r.lines.length > 0).length
  return `The match is ready: score ${match.score} out of 100, ${scoreWord(match.score).toLowerCase()}, ${count(reasons, 'match reason', 'match reasons')} and ${count(gaps, 'gap', 'gaps')}.`
}
