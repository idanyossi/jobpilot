import type { JobPosting } from './demoData'

/** The word for a Match score: strong 70–100, partial 40–69, weak 0–39. */
export function scoreWord(score: number) {
  if (score >= 70) return 'Strong match'
  if (score >= 40) return 'Partial match'
  return 'Weak match'
}

/** "Not in Tal’s experience: Swift, iOS, game development", or null with no gaps. */
export function gapLine(seeker: string, gaps: string[]) {
  return gaps.length ? `Not in ${seeker}’s experience: ${gaps.join(', ')}` : null
}

/** Screen-reader text after a cited line: "Cited by match reasons 3 and 4." */
export function citedBy(reasonNumbers: number[]) {
  if (reasonNumbers.length === 1) return `Cited by match reason ${reasonNumbers[0]}.`
  const last = reasonNumbers[reasonNumbers.length - 1]
  return `Cited by match reasons ${reasonNumbers.slice(0, -1).join(', ')} and ${last}.`
}

/**
 * What the live region says when the selection changes: the approved
 * sentence, then every reason and any gap (author's choice in ticket #30).
 */
export function announcement(seeker: string, posting: JobPosting) {
  const { score, reasons, gaps } = posting.match
  const title = posting.title[0].toLowerCase() + posting.title.slice(1)
  const count = `${reasons.length} match ${reasons.length === 1 ? 'reason' : 'reasons'}`
  const parts = [
    `${posting.company}, ${title}: match score ${score} out of 100, ${scoreWord(score).toLowerCase()}, ${count}.`,
    ...reasons.map((reason, index) => `${index + 1}. ${reason.text}.`),
  ]
  const gap = gapLine(seeker, gaps)
  if (gap) parts.push(`${gap}.`)
  return parts.join(' ')
}
