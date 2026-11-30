# Security and data protection

The register holds personal data of about 900,000 people: names, phone numbers, locations and party affiliation. **Political opinion is sensitive personal data** under the Nigeria Data Protection Act 2023 (NDPA) and the GAID 2025. Treat this system accordingly.

## Controls implemented

| Area | Control |
|---|---|
| Authentication | Email + password; bcrypt (cost 12); password policy (12+ characters, mixed case, number, symbol, no name/email); forced change of temporary passwords; constant-time handling of unknown accounts |
| Brute force | Per-IP and per-account rate limits, shared across instances through MongoDB; account locked for 15 minutes after 5 failures; every attempt audited |
| Sessions | 256-bit random token in an `httpOnly`, `Secure`, `SameSite=Lax` cookie; only an HMAC of it is stored; 60-minute idle and 12-hour absolute limits; revoked on password change, role change and suspension; users can sign out their other devices |
| Authorisation | Four roles; permissions checked on the server in every page (`requireUser`), API route (`apiUser`) and server action (`actionUser`); users cannot manage peers or superiors; the last Super Admin cannot be removed |
| Phone numbers | Returned by the API only with `members.read_phone`, otherwise masked or omitted, including in history, exports and previews |
| Exports | Need `members.export`; at most `EXPORT_MAX_ROWS` rows; rate-limited (10 per hour); audited with filters, row count and whether phones were included; CSV formula injection neutralised |
| Public site | Shows aggregates only; no endpoint exposes member IDs, names or phones; Super Admins choose which aggregates are public |
| Input validation | zod schemas on every action and route; regex input escaped; no user-supplied query operators; uploads restricted to `.csv`/`.xlsx` and size-checked |
| CSRF | Server actions verify Origin (built into Next.js); route handlers reject cross-origin state-changing requests |
| Headers | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a permissions policy; `/admin` is `no-store` and `noindex` |
| Audit | Directory searches and list browsing are **not** logged, and append-only is app behaviour, not enforced by the database. Log of sign-ins (including failures and lockouts), member record views, corrections (with masked phone diffs), exports, report downloads, imports, quality actions, user and role changes, settings and content changes, and access-denied events |
| Data integrity | Imports never overwrite administrator corrections; every correction keeps the previous value, who made it, when and why; nothing is deleted automatically |
| Secrets | Server-only environment variables validated at start-up; `.env*`, spreadsheets and CSVs are git-ignored |

## Operational responsibilities (NDPA)

* **Lawful basis and notice.** Make sure members were told how their data is used (a membership privacy notice). Publish a privacy policy on the public site.
* **Data Protection Officer.** As a processor of sensitive data at scale, the party should designate a DPO and file annual compliance audit returns with the NDPC.
* **Least privilege.** Give most staff the Viewer or Data Officer role. Phone access (`members.read_phone`) and exports should be rare.
* **Exports.** Exported files leave the system's controls. Keep them on encrypted devices, never on personal messaging apps, and delete them when the job is done.
* **Breach response.** If a breach is suspected, suspend affected accounts (User Management → Suspend), revoke sessions, review the audit log and notify the NDPC within **72 hours** where required.
* **Retention.** Agree retention periods for audit logs and quarantined rows. Both are kept until deleted deliberately.
* **Hosting.** Atlas encrypts data at rest and in transit. Record where the cluster region sits for cross-border transfer documentation.

## Further hardening (recommended)

* Add TOTP two-factor authentication for Super Admin and Admin accounts.
* Put Vercel's firewall or bot protection in front of `/login`.
* Restrict admin access by IP (VPN or secretariat office IPs) using Vercel firewall rules.
* Run periodic penetration tests and dependency audits (`npm audit`).
