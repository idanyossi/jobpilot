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
