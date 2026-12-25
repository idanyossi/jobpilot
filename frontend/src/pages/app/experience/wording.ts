import type { DocumentSummary, Kind, LineStatus } from './experienceApi'

// The Experience pages' shared words. The glossary's terms, in lower case in
// running text; never "chunk" (GLOSSARY.md).

export const KIND_LABEL: Record<Kind, string> = {
  resume: 'Resume',
  project: 'Project write-up',
}

/** The API's limits (backend/internal/experience), checked here first. */
export const MAX_TEXT_BYTES = 100_000
export const MAX_TITLE_LENGTH = 200
export const MAX_QUERY_LENGTH = 500

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** "14 December 2026", in the reader's time zone. */
export const formatDate = (iso: string) => dateFormat.format(new Date(iso))

/** "Resume, added 14 December 2026", and when it was last replaced. */
export function documentDates(doc: DocumentSummary): string {
  const added = `${KIND_LABEL[doc.kind]}, added ${formatDate(doc.createdAt)}`
  // A replace always moves updatedAt; adding sets both at once.
  const replaced = Date.parse(doc.updatedAt) - Date.parse(doc.createdAt) > 1000
  return replaced ? `${added}, replaced ${formatDate(doc.updatedAt)}` : added
}

/** "12 lines, all waiting to be processed.", "12 lines: 10 processed, 2 couldn’t be processed." */
export function linesProgress({ lineCount, lineStatus }: DocumentSummary): string {
  const lines = lineCount === 1 ? '1 line' : `${lineCount} lines`
  if (lineStatus.pending === lineCount) {
    return lineCount === 1
      ? `${lines}, waiting to be processed.`
      : `${lines}, all waiting to be processed.`
  }
  if (lineStatus.embedded === lineCount) {
    return lineCount === 1 ? `${lines}, processed.` : `${lines}, all processed.`
  }
  const parts = []
  if (lineStatus.embedded) parts.push(`${lineStatus.embedded} processed`)
  if (lineStatus.pending) parts.push(`${lineStatus.pending} waiting to be processed`)
  if (lineStatus.failed) parts.push(`${lineStatus.failed} couldn’t be processed`)
  return `${lines}: ${parts.join(', ')}.`
}

/** Announced when a document's last waiting line is done. */
export function settledNews({ title, lineCount, lineStatus }: DocumentSummary): string {
  if (lineStatus.failed > 0) {
    return `“${title}”: ${lineStatus.failed} of ${lineCount} lines couldn’t be processed.`
  }
  return lineCount === 1
    ? `“${title}”: its line is processed.`
    : `“${title}”: all ${lineCount} lines are processed.`
}

const total = (docs: DocumentSummary[], status: LineStatus) =>
  docs.reduce((sum, doc) => sum + doc.lineStatus[status], 0)

/**
 * What a search found, announced and shown: "3 lines for “led a team”,
 * nearest first.", or why there are none.
 */
export function searchOutcome(query: string, found: number, docs: DocumentSummary[]): string {
  if (found > 1) return `${found} lines for “${query}”, nearest first.`
  if (found === 1) return `1 line for “${query}”.`
  if (total(docs, 'embedded') > 0) return `No lines found for “${query}”. Try other words.`
  return total(docs, 'pending') > 0
    ? 'Nothing to search yet: your lines are still waiting to be processed. Search again when they’re done.'
    : 'Nothing to search yet: your lines couldn’t be processed. Process them again from the list below.'
}

/** "2 of your 14 lines aren’t processed, so…", or nothing when the search covered them all. */
export function searchCoverage(docs: DocumentSummary[]): string | undefined {
  const missing = total(docs, 'pending') + total(docs, 'failed')
  if (missing === 0) return undefined
  const all = missing + total(docs, 'embedded')
  return `${missing} of your ${all} lines ${missing === 1 ? 'isn’t' : 'aren’t'} processed, so this search didn’t cover ${missing === 1 ? 'it' : 'them'}.`
}

/** "0.87", with a real minus sign and never "-0.00". */
export function formatSimilarity(similarity: number): string {
  const text = similarity.toFixed(2)
  return text === '-0.00' ? '0.00' : text.replace('-', '−')
}

/** Said when the API can't be reached or fails on its side. */
export const UNREACHABLE = 'JobPilot didn’t answer. Check your connection and try again.'
