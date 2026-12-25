/**
 * The accounts the full-stack suite may sign up. run.mjs puts the same list in
 * the API's signup allowlist (its ACCOUNT_COUNT), and the database starts
 * empty each run, so every test takes its own number and signs up fresh.
 */
export const accountEmail = (n: number) => `fullstack-${n}@example.test`

export const PASSWORD = 'a long test password'
