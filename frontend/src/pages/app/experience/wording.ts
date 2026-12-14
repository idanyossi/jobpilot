import type { DocumentSummary, Kind } from './experienceApi'

// The Experience pages' shared words. The glossary's terms, in lower case in
// running text; never "chunk" (GLOSSARY.md).

export const KIND_LABEL: Record<Kind, string> = {
  resume: 'Resume',
  project: 'Project write-up',
}

/** The API's limits (backend/internal/experience), checked here first. */
export const MAX_TEXT_BYTES = 100_000
export const MAX_TITLE_LENGTH = 200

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

/** "12 lines, waiting to be processed." */
export function linesProgress({ lineCount, lineStatus }: DocumentSummary): string {
  const lines = lineCount === 1 ? '1 line' : `${lineCount} lines`
  if (lineStatus.pending === lineCount) {
    return lineCount === 1
      ? `${lines}, waiting to be processed.`
      : `${lines}, all waiting to be processed.`
  }
  const parts = []
  if (lineStatus.embedded) parts.push(`${lineStatus.embedded} processed`)
  if (lineStatus.pending) parts.push(`${lineStatus.pending} waiting to be processed`)
  if (lineStatus.failed) parts.push(`${lineStatus.failed} couldn’t be processed`)
  return `${lines}: ${parts.join(', ')}.`
}

/** Said when the API can't be reached or fails on its side. */
export const UNREACHABLE = 'JobPilot didn’t answer. Check your connection and try again.'
