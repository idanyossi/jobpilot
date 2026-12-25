import { formatDate } from '../experience/wording'
import type { PostingSummary } from './postingsApi'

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
