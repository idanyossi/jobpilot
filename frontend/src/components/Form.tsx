import type { ComponentProps, ReactNode } from 'react'

type Props = Omit<ComponentProps<'form'>, 'onSubmit'> & {
  /** Called with the form; the page is never reloaded or sent anywhere. */
  onSubmit: (form: HTMLFormElement) => void
}

/**
 * A `<form>` that validates itself: the browser's own bubbles are off
 * (`noValidate`) so errors are shown in the fields, and submitting only calls
 * `onSubmit`. `method="post"` keeps a password out of the address bar even if a
 * submit ever slipped through.
 */
export default function Form({ onSubmit, className = '', ...props }: Props) {
  return (
    <form
      noValidate
      method="post"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(event.currentTarget)
      }}
      className={`grid gap-6 ${className}`}
      {...props}
    />
  )
}

/**
 * Says what happened after a submit. Keep it mounted, so that screen readers
 * notice what appears in it. With no children it takes no visible room.
 */
export function FormStatus({ children }: { children?: ReactNode }) {
  return <div role="status">{children}</div>
}
