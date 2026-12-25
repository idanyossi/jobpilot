# Rate limits in memory, keyed by the connection and the email

Failed logins and signups are limited per IP address and per email, and wrong passwords at the two Settings endpoints per signed-in user. The counts live in the API's memory (JobPilot runs as one instance), use a fixed window that opens at a key's first failure, and are checked before the password is hashed, since hashing is the expensive part. Limits are set by environment variables (`JOBPILOT_LIMIT_*`) with strict defaults.

## Decisions

- **The address is the connection's.** `X-Forwarded-For` and similar headers are ignored: anyone can send them, so trusting them would let a caller pick a fresh "address" for every attempt. When a reverse proxy is put in front (deploy milestone), a trusted-proxy setting must be added before the headers are read. IPv6 addresses are grouped by /64.
- **A limit on the email can lock its owner out.** Someone who fails on purpose for a victim's email blocks that email's logins until the window closes (15 minutes by default), even with the right password. Options: no per-email limit, which leaves slow guessing of one account from many addresses unchecked; or a limit per email *and* address, which stops the lockout but lets many addresses guess freely. Chosen: a per-email limit. The lockout is short, ends by itself, and the answer is the same for emails with and without an account, so it reveals nothing. For an invite-only portfolio app that is the better trade.
- **Memory has a ceiling.** Each limit remembers at most `JOBPILOT_LIMIT_MAX_KEYS` keys; expired entries are dropped first, then the oldest window. An attacker needs many addresses to push out one entry, and each costs them requests.
- **Only failures count.** Successful logins are never penalised. A success clears the email's (or user's) count, not the address's.

## Consequences

- A restart forgets all counts. With more than one instance, each would count alone; moving to a shared store would be needed then.
- Behind a proxy without the trusted-proxy setting, every visitor would share the proxy's address and one person's failures would block everyone: do that setting before deploying behind one.
