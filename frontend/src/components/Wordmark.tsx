import { Link } from 'react-router'
import { PenRing } from './PenMarks'

/**
 * The monogram and "JobPilot", linking home: the public site's home in the
 * site header, the app's in the app header. The one link without an
 * underline: it's a logo.
 */
export default function Wordmark({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-12 items-center gap-2 font-serif text-lead font-bold no-underline"
    >
      {/* Decorative: "JobPilot" names the link. */}
      <span aria-hidden="true" className="relative grid size-8 place-items-center">
        <PenRing className="absolute inset-0 size-full stroke-3" />J
      </span>
      JobPilot
    </Link>
  )
}
