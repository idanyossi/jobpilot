import { api } from '../../../api'

// The Job postings API (backend/internal/server/postings.go), typed.

/** A Job posting in the list: no text. */
export type PostingSummary = {
  id: number
  company: string
  title: string
  /** An http or https address, or empty when there is none. */
  url: string
  /** ISO 8601. */
  createdAt: string
  updatedAt: string
}

export type Posting = PostingSummary & { text: string }

/** What the reader sends to add or correct a posting. */
export type PostingDraft = { company: string; title: string; url: string; text: string }

export const POSTINGS = '/postings'
export const postingPath = (id: number | string) => `${POSTINGS}/${id}`

export function addPosting(draft: PostingDraft) {
  return api<{ posting: Posting }>(POSTINGS, { method: 'POST', body: JSON.stringify(draft) })
}

export function updatePosting(id: number, draft: PostingDraft) {
  return api<{ posting: Posting }>(postingPath(id), { method: 'PUT', body: JSON.stringify(draft) })
}

export function deletePosting(id: number) {
  return api<null>(postingPath(id), { method: 'DELETE' })
}

/** An Experience line that a Match reason cites, as it is now. */
export type CitedLine = {
  id: number
  section: string
  text: string
  document: { id: number; title: string }
}

/** One thing a posting asks for. A Match reason unless `not_shown`: then a Gap. */
export type Requirement = {
  text: string
  mustHave: boolean
  verdict: 'shown' | 'partly_shown' | 'not_shown'
  /** The model's sentence; empty for a Gap, and once a line it cited is deleted. */
  reason: string
  /** The cited lines that still exist. */
  lines: CitedLine[]
}

export type Match =
  | { status: 'waiting'; waitingFor: 'model' | 'lines' | 'experience' | 'failed_lines' }
  | { status: 'failed'; failure: string }
  | {
      status: 'ready'
      /** Missing when the posting has no Requirements. */
      score?: number
      model: string
      finishedAt: string
      /** How many lines weren't looked at, because they couldn't be processed. */
      linesMissed?: number
      requirements?: Requirement[]
    }

export const matchPath = (postingId: number) => `${postingPath(postingId)}/match`

export function retryMatch(postingId: number) {
  return api<{ match: Match }>(`${matchPath(postingId)}/retry`, { method: 'POST' })
}
