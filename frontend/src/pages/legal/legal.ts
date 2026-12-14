import { AUTHOR } from '../../site'

/** Facts the legal pages share. */

/** The person who runs JobPilot (the GDPR controller). */
export const OPERATOR = AUTHOR.name

/** Where privacy, terms and accessibility requests go. */
export const CONTACT_EMAIL = 'idaniv1000@gmail.com'

/** The accessibility coordinator that Israeli regulations ask the statement to name. */
export const COORDINATOR = {
  name: AUTHOR.name,
  /** The same name in Hebrew letters, for the Hebrew statement. */
  nameHe: 'עידן יוסיפוב',
  /** As shown, and in international form for the `tel:` link. */
  phone: '050-444-8481',
  phoneLink: '+972504448481',
  email: CONTACT_EMAIL,
}

/** When each page was last reviewed against the site, as an ISO date. */
export const LAST_UPDATED = {
  privacy: '2026-12-14',
  terms: '2026-12-14',
  accessibility: '2026-12-04',
}

/** The two language versions of the accessibility statement. */
export const ACCESSIBILITY_ROUTES = { en: '/accessibility', he: '/he/accessibility' }
