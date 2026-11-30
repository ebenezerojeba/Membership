# Architecture

## Overview

```
                 ┌──────────────── Next.js 16 (App Router, Node runtime) ─────────────────┐
 Public visitors │  (public)/*  — aggregate statistics only, cached 5 min (unstable_cache)│
                 │                                                                        │
 Administrators  │  proxy.ts  — cookie gate + no-store headers for /admin, /api/admin     │
                 │  admin/*   — server components; every page calls requireUser(perm)     │
                 │  api/admin — route handlers: apiUser(req, perm) = authN + authZ +      │
                 │              same-origin check + MongoDB-backed rate limit             │
                 │  Server Actions — actionUser(perm), zod validation, audit              │
                 │                                                                        │
                 │  lib/services  (data access layer, server-only)                        │
                 │  lib/import    (streaming readers, normaliser, resumable engine)       │
                 │  lib/analytics (aggregation pipelines → stats snapshot)                │
                 └──────────────────────────────┬─────────────────────────────────────────┘
                                                │ Mongoose (pooled, reused per instance)
                                        MongoDB Atlas
 Operators ── scripts/*.mts (tsx) ──────────────┘  initial import, seed, admin bootstrap, audit
```

Design choices:

* **Cache Components are disabled** (`cacheComponents: false`). The portal is per-user and per-request. Public pages render dynamically but read cached aggregates, so the database is queried at most every few minutes.
* **Sessions are opaque random tokens.** Only an HMAC of the token is stored in MongoDB, so sessions can be revoked instantly (suspension, password change, "sign out everywhere"). Cookies are `httpOnly`, `secure` in production and `SameSite=Lax`, with idle and absolute timeouts.
* **Authorisation happens close to the data.** The proxy only redirects signed-out visitors. Every page, route handler and server action re-checks the session and the required permission.

## Folder structure

```
scripts/                 operator CLIs (never deployed as routes)
  import-members.mts     server-side import of large files (analyse → confirm → commit, resumable)
  audit-dataset.mts      Phase 1 data audit → docs/data-audit/audit-report.json
  create-admin.mts       bootstrap / reset a Super Admin with a one-time password
  seed.mts               roles, geographic reference, site settings (idempotent)
  refresh-stats.mts      duplicate scan + analytics snapshot
  dev-mongo.mts          local disk-backed mongod for development
src/
  app/
    (public)/            home, about, lgas, lgas/[slug], lcdas, news, news/[slug], contact
    (auth)/              login, change-password, auth server actions
    admin/               dashboard, members, geography, analytics, reports, imports,
                         quality, users, audit, settings, content
    api/admin/           members (search, export), imports (chunks, run, confirm…), reports
  components/
    ui/                  design-system primitives (shadcn-style on Radix)
    charts/              Recharts wrappers + Lagos choropleth (d3-geo)
    admin/, public/, brand/
  data/                  lagos-wards.json (245 wards), lagos-lga-boundaries.json (GRID3, CC BY 4.0)
  lib/
    auth/                permissions (RBAC), sessions, password policy, guards
    db/                  connection
    models/              Mongoose models
    services/            members, imports, stats, public, audit, seed
    import/              normalize (data rules), readers (CSV/XLSX streams), engine
    analytics/           aggregation pipelines, reports
    geo/                 LGA/ward/LCDA reference
    security/            rate limiting, request helpers
    validation/          zod schemas
tests/                   vitest: normalisation unit tests, engine + service integration tests
docs/                    this documentation
```

## Data model

| Collection | Purpose | Key indexes |
|---|---|---|
| `members` | One document per member | `memberId` (unique); `searchTokens+lga`; `lastName+firstName`; `firstName`; `middleName`; `lga+ward+lastName+firstName`; `lga+lastName+firstName`; `lga+ward+registrationDate`; `registrationDate`; `state+lga`; `phone`; `personKey`; `quality.flags+lga`; `quality.acknowledged` (sparse); `source.jobId` |
| `adminusers` | Administrator accounts (bcrypt cost 12, lockout fields) | `email` (unique), `role` |
| `roles` | The four system roles (reference copy; enforcement uses `lib/auth/permissions.ts`) | `key` |
| `sessions` | Hashed session tokens | `tokenHash` (unique), `userId`, TTL on `expiresAt` |
| `importjobs` | Live state of each import (mapping, checkpoints, lock, summary, result) | `createdAt`, `status`, `fileHash` |
| `importstagingrows` | Validated rows awaiting confirmation (deleted after commit, 14-day TTL) | `jobId+memberId` (unique: catches in-file duplicates), `jobId+row` |
| `importrowerrors` | Quarantined rows, preserved verbatim for review | `jobId+row` (unique), `status` |
| `importuploadchunks` | Browser uploads in ≤4 MB parts (deleted when the job ends) | `jobId+index` (unique) |
| `importhistories` | Immutable outcome record of every finished import | `finishedAt` |
| `auditlogs` | Activity log (the app only adds entries; the database does not enforce this) | `at`, `actorId+at`, `action+at`, `targetType+targetId+at` |
| `geographicreferences` | State, 20 LGAs, 245 wards, 37 LCDAs with verification status | `type+parentLga+slug` (unique) |
| `statssnapshots` | Pre-computed analytics with `computedAt` | `key` |
| `newsposts`, `leaders`, `sitesettings` | Public content managed in the portal | |
| `ratelimits` | Fixed-window counters (work across serverless instances) | `key`, TTL |

### Member document

```jsonc
{
  "memberId": "APC240110002315",           // string, unique
  "firstName": "ADEDAMOLA", "middleName": "PETER", "lastName": "IDOWU",
  "fullName": "ADEDAMOLA PETER IDOWU",
  "phone": "08135795003",                   // normalised string, or null if unusable
  "state": "LAGOS", "lga": "AGEGE", "lgaCode": "01", "ward": "ORILE AGEGE/OKO OBA", "wardCode": "10",
  "registrationDate": "2026-05-05T00:00:00Z",
  "searchTokens": ["ADEDAMOLA", "PETER", "IDOWU"],     // name search
  "personKey": "ADEDAMOLA|IDOWU|08135795003",           // duplicate-person detection
  "quality": { "flags": [], "severity": "ok", "isComplete": true, "isValid": true, "acknowledged": [] },
  "source": { "jobId": "…", "row": 2, "importedAt": "…", "raw": { /* only values changed by normalisation */ } },
  "corrections": [ { "field": "lastName", "from": "…", "to": "…", "byName": "…", "reason": "…", "at": "…" } ],
  "correctedFields": ["lastName"]
}
```

**Imported data and corrections are kept distinct.** The top-level fields hold current values. `source.raw` holds what the file said whenever normalisation changed it. `corrections[]` records every administrative change, including the original value. Fields listed in `correctedFields` are never overwritten by later imports.

## Import architecture (streaming, resumable, idempotent)

```
file ──stream──► reader (csv-parse | ExcelJS WorkbookReader) ──► normalizeRow() ──┬─► staging (insertMany, unordered)
                                                                                  └─► quarantine (upsert by jobId+row)
            ANALYZE: batches of 2,000 · checkpoint after each batch · summary computed from staging

administrator reviews summary ── confirms + chooses policy ──►

            COMMIT: staging in row order, batches of 1,000 → members.bulkWrite(upsert by memberId)
                    checkpoint after each batch · final counts recomputed from the database
```

* **Memory stays flat.** Rows stream one at a time. XLSX files use ExcelJS's streaming reader; CSV uses `csv-parse`. Only one batch is held in memory.
* **Time-boxed slices.** `analyzeSlice` and `commitSlice` stop after a time budget and resume from the checkpoint. The CLI uses 10-minute slices; the web portal uses 20-second slices driven by the browser, which suits serverless limits. A lease lock (`lock.owner` and `lock.expiresAt`) ensures only one worker processes a job at a time.
* **Idempotent.**
  * Staging rows are unique on `(jobId, memberId)`: a replayed row is recognised as the same row, while a second row with the same ID is quarantined as an in-file duplicate.
  * Commits are upserts keyed on `memberId`.
  * Quarantine writes are upserts keyed on `(jobId, row)`.
  * Re-running any slice after a crash is therefore harmless.
* **Duplicate imports are prevented.** Each file's SHA-256 is recorded. Re-importing an already completed file needs an explicit override, and a file that is already in progress resumes its existing job.
* **Explicit overwrite policy:**
  * `skip_existing` (default): existing member IDs are never touched.
  * `update_source`: imported fields are refreshed, except fields an administrator has corrected.
* **Two entry points, one engine.**
  * `npm run data:import` handles the initial 900k-row register and any large file, from a controlled machine.
  * The web Data Import page handles files up to `IMPORT_UPLOAD_MAX_MB` (Excel: `IMPORT_XLSX_MAX_MB`), uploaded in 4 MB parts.

## Search strategy

* **Member ID:** an exact match, or an anchored prefix on the unique index.
* **Names:** every typed word must prefix-match one of the name tokens (multikey index on `searchTokens`). Results are returned in index order ("best name match"), which keeps searches across 900k records in the tens of milliseconds. Explicit column sorts use the compound indexes.
* **Paging:** server-side and capped at 20,000 results deep. Beyond that, users narrow the search with filters.
* **Counts:** exact counts have a 5-second limit and fall back to a "10,000+" lower bound. An unfiltered list uses the collection's estimated count.

Measured on the full register (local MongoDB):

| Query | Time |
|---|---:|
| Exact member ID | 7 ms |
| Two-word name | 10–80 ms |
| LGA + ward page | 15 ms |
| Flag filter | 65–80 ms |
| Page 800 of the full list | 140 ms |
| Broadest possible query (`a`, 486k matches) | 1.2 s |

## Analytics

`computeStats()` runs separate MongoDB aggregation pipelines in parallel and stores the result with its `computedAt` time in `statssnapshots`. Over 900,499 records this takes about 9 s. The pipelines cover:

* totals, completeness, flag counts, completeness per field
* LGA, ward, month and day distributions
* duplicate groups

The snapshot is refreshed after every import, from the dashboard, and by `npm run stats:refresh`. Every figure therefore comes from the database, and pages stay fast. A correction updates the record immediately; aggregate figures follow at the next refresh.

## Development phases (status)

| Phase | Status |
|---|---|
| 1. Dataset inspection & audit | ✅ `docs/DATA_AUDIT.md` |
| 2. Architecture & database design | ✅ this document |
| 3. Project initialisation & design system | ✅ tokens in `globals.css`, primitives in `components/ui` |
| 4. Public website | ✅ home, about, LGAs (+ detail), LCDAs, news (+ article), contact |
| 5. Authentication & RBAC | ✅ sessions, lockout, password policy, 4 roles, server-side enforcement |
| 6. Admin dashboard | ✅ |
| 7. Membership directory & search | ✅ search, filters, sorting, pagination, details, corrections, export |
| 8. CSV/Excel import engine | ✅ CLI + web wizard, verified on the 900,499-row register |
| 9. Geographic explorer | ✅ choropleth map, LGA comparison, ward drill-down, LCDA verification |
| 10. Analytics & reporting | ✅ analytics tabs, 5 aggregate reports (CSV/XLSX), printable summary |
| 11. Data quality & audit logs | ✅ flags, duplicates, quarantine review, audit log viewer |
| 12. Security, performance & deployment | ✅ tests, load-tested queries, `docs/DEPLOYMENT.md`, `docs/SECURITY.md` |
