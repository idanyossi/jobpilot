/*
 * The checks the signup and login forms make, and what they say. The copy was
 * approved by the author in ticket #28. The auth API will have to enforce the
 * same minimum length when it exists.
 */

export const PASSWORD_MIN_LENGTH = 8

export type Mode = 'signup' | 'login'

/** One @, something before it, and a dot inside what follows. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emailError(value: string): string | undefined {
  const email = value.trim()
  if (!email) return 'Enter your email address.'
  if (!EMAIL.test(email)) return 'Enter an email address like name@example.com.'
}

/** Only signup has a minimum length: a login password already exists. */
export function passwordError(value: string, mode: Mode): string | undefined {
  if (!value) return mode === 'signup' ? 'Enter a password.' : 'Enter your password.'
  if (mode === 'signup' && value.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`
  }
}
