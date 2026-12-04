import { useId } from 'react'

/*
 * Mirrors the high-level view in docs/ARCHITECTURE.md: change both together.
 * Two drawings of the same thing, left to right from `lg` and top to bottom
 * below it; only the one on show is in the accessibility tree.
 */
const LABEL =
  'Architecture diagram: the browser calls the API. The API and the worker, which is in progress, share one Postgres database, and both reach the AI provider and Gmail.'

type Node = {
  name: string
  detail: string
  /** Not built yet: dashed. */
  planned?: boolean
}

const NODES = {
  browser: { name: 'Browser', detail: 'React, TypeScript' },
  api: { name: 'API', detail: 'Go, chi, pgx' },
  postgres: { name: 'Postgres', detail: 'with pgvector' },
  worker: { name: 'Worker', detail: 'Go, in progress', planned: true },
  providers: { name: 'AI provider, Gmail', detail: 'your key, read-only' },
} satisfies Record<string, Node>

type Drawing = {
  viewBox: string
  /** Where each box starts, and its width. All boxes are 64 tall. */
  boxes: Record<keyof typeof NODES, { x: number; y: number; width: number }>
  /** One path per arrow, drawn toward its head. */
  arrows: string[]
}

const WIDE: Drawing = {
  viewBox: '0 0 600 266',
  boxes: {
    browser: { x: 1, y: 1, width: 150 },
    api: { x: 215, y: 1, width: 150 },
    postgres: { x: 449, y: 1, width: 150 },
    worker: { x: 449, y: 121, width: 150 },
    providers: { x: 185, y: 201, width: 210 },
  },
  arrows: [
    'M151 33H215',
    'M365 33H449',
    'M504 65V121',
    'M544 121V65',
    'M290 65V201',
    'M524 185V233H395',
  ],
}

const TALL: Drawing = {
  viewBox: '0 0 320 466',
  boxes: {
    browser: { x: 33, y: 1, width: 210 },
    api: { x: 33, y: 101, width: 210 },
    postgres: { x: 33, y: 201, width: 210 },
    worker: { x: 33, y: 301, width: 210 },
    providers: { x: 33, y: 401, width: 210 },
  },
  arrows: [
    'M138 65V101',
    'M138 165V201',
    'M118 265V301',
    'M158 301V265',
    'M138 365V401',
    'M243 133H291V433H243',
  ],
}

export default function ArchitectureDiagram({ className = '' }: { className?: string }) {
  return (
    <div className={className}>
      <Diagram drawing={WIDE} className="hidden w-full lg:block" />
      <Diagram drawing={TALL} className="w-full max-w-note lg:hidden" />
    </div>
  )
}

function Diagram({ drawing, className }: { drawing: Drawing; className: string }) {
  const head = useId()
  return (
    <svg role="img" aria-label={LABEL} viewBox={drawing.viewBox} className={className}>
      <defs>
        <marker
          id={head}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="8"
          markerHeight="8"
          orient="auto"
        >
          <path d="M0 0 10 5 0 10z" className="fill-ink" />
        </marker>
      </defs>
      {drawing.arrows.map((d) => (
        <path
          key={d}
          d={d}
          className="fill-none stroke-ink"
          strokeWidth="1.5"
          markerEnd={`url(#${head})`}
        />
      ))}
      {Object.entries<Node>(NODES).map(([key, { name, detail, planned }]) => {
        const { x, y, width } = drawing.boxes[key as keyof typeof NODES]
        return (
          <g key={key} textAnchor="middle">
            <rect
              x={x}
              y={y}
              width={width}
              height="64"
              className="fill-sheet stroke-ink"
              rx="4"
              strokeWidth="1.5"
              strokeDasharray={planned ? '6 4' : undefined}
            />
            <text x={x + width / 2} y={y + 28} className="fill-ink text-small font-bold">
              {name}
            </text>
            <text x={x + width / 2} y={y + 49} className="fill-graphite text-caption">
              {detail}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
