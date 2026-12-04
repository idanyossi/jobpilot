/**
 * The demo's scripted data: one fictional job seeker and three fictional
 * Job postings, approved in docs/design/README.md ("Demo data"). Nothing here
 * comes from, or goes to, the API.
 */

export type ExperienceLine = { id: string; text: string }

export type MatchReason = {
  text: string
  /** The Experience lines this reason rests on. A Match reason always cites. */
  cites: string[]
}

export type Match = {
  /** 0 to 100. */
  score: number
  reasons: MatchReason[]
  /** What the posting asks for that the Experience doesn't show. Never a Match reason. */
  gaps: string[]
}

export type JobPosting = {
  id: string
  company: string
  title: string
  summary: string
  match: Match
}

export const SEEKER = 'Tal'

export const EXPERIENCE: ExperienceLine[] = [
  {
    id: 'e1',
    text: 'Built the order-tracking service for a regional grocery delivery app in Go and Postgres.',
  },
  {
    id: 'e2',
    text: 'Cut checkout API latency from 900 ms to 180 ms by adding query indexes and a read cache.',
  },
  { id: 'e3', text: 'Led a team of four engineers across Tel Aviv and Lisbon for 18 months.' },
  { id: 'e4', text: 'Wrote the accessibility test suite for the company’s React design system.' },
  {
    id: 'e5',
    text: 'Ran weekly on-call for the payments service and wrote its incident runbooks.',
  },
  { id: 'e6', text: 'Mentored two junior developers through their first production releases.' },
]

/** The first posting is selected when the page opens. */
export const POSTINGS: JobPosting[] = [
  {
    id: 'kettleby',
    company: 'Kettleby Freight',
    title: 'Senior backend engineer',
    summary:
      'Go services for shipment tracking on Postgres, an on-call rotation, and leading a small team.',
    match: {
      score: 86,
      reasons: [
        { text: 'Has built a tracking service in Go and Postgres', cites: ['e1'] },
        { text: 'Has made a slow Postgres-backed API fast', cites: ['e2'] },
        { text: 'Has led a small team across time zones', cites: ['e3', 'e6'] },
        { text: 'Has run on-call and written runbooks', cites: ['e5'] },
      ],
      gaps: [],
    },
  },
  {
    id: 'fernhollow',
    company: 'Fernhollow Health',
    title: 'Full-stack engineer',
    summary:
      'A patient portal in React, built to WCAG accessibility standards and deployed on Kubernetes.',
    match: {
      score: 58,
      reasons: [
        { text: 'Has tested a React design system for accessibility', cites: ['e4'] },
        { text: 'Has built backend services like the portal needs', cites: ['e1'] },
      ],
      gaps: ['Kubernetes'],
    },
  },
  {
    id: 'pebblewick',
    company: 'Pebblewick Games',
    title: 'iOS developer',
    summary: 'Swift and mobile game development for a casual games studio.',
    match: {
      score: 21,
      reasons: [
        { text: 'Has mentored junior developers, which the posting values', cites: ['e6'] },
      ],
      gaps: ['Swift', 'iOS', 'game development'],
    },
  },
]
