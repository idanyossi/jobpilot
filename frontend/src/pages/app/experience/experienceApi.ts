import { api } from '../../../api'

// The Experience API (backend/internal/server/experience.go), typed.

export type Kind = 'resume' | 'project'

/** Where a line is in the embedding pipeline. Everything is pending until #59. */
export type LineStatus = 'pending' | 'embedded' | 'failed'

/** An Experience document in the list: no text, no lines, just their count. */
export type DocumentSummary = {
  id: number
  title: string
  kind: Kind
  /** ISO 8601. */
  createdAt: string
  updatedAt: string
  lineCount: number
  lineStatus: Record<LineStatus, number>
}

/** One Experience line. Its id is stable for as long as the line exists. */
export type ExperienceLine = {
  id: number
  position: number
  /** The heading it sits under; empty before the first heading. */
  section: string
  text: string
  status: LineStatus
  failure?: string
}

export type ExperienceDocument = DocumentSummary & { text: string; lines: ExperienceLine[] }

/** What the reader sends to add or replace a document. */
export type Draft = { title: string; kind: Kind; text: string }

export const DOCUMENTS = '/experience/documents'
export const documentPath = (id: number | string) => `${DOCUMENTS}/${id}`

export function addDocument(draft: Draft) {
  return api<{ document: ExperienceDocument }>(DOCUMENTS, {
    method: 'POST',
    body: JSON.stringify(draft),
  })
}

export function replaceDocument(id: number, draft: Draft) {
  return api<{ document: ExperienceDocument }>(documentPath(id), {
    method: 'PUT',
    body: JSON.stringify(draft),
  })
}

export function deleteDocument(id: number) {
  return api<null>(documentPath(id), { method: 'DELETE' })
}
