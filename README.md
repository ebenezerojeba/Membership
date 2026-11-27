# APC Lagos Membership Portal

**Membership Intelligence and Management System** for the All Progressives Congress, Lagos State chapter.

It has two connected experiences that share one visual identity:

* **Public website.** Organisation information, aggregate membership statistics, the 20 LGAs with an interactive map, verified LCDAs, news and contact details. It never exposes individual records.
* **Administrative portal.** For authorised administrators only:
  * dashboard and membership directory (search, filters, corrections, export)
  * geographic explorer, analytics and aggregate reports
  * CSV/Excel import engine with import history
  * data-quality review, user management, audit logs, settings, and news and content publishing

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn-style components on Radix · Lucide · Recharts · d3-geo · MongoDB + Mongoose · Zod · React Hook Form · TanStack Table · ExcelJS / csv-parse · Vitest.

## Quick start (local)

```bash
npm install
npm run db:local                       # terminal 1: local MongoDB on :27027
cp .env.example .env.local             # set MONGODB_URI=mongodb://127.0.0.1:27027/?directConnection=true and a SESSION_SECRET
npm run db:seed                        # indexes, roles, geography reference, settings
npm run admin:create -- --email you@example.org --name "Your Name"   # prints a one-time password
npm run data:import -- --file "APC Members Register.xlsx"            # validates, asks for confirmation, imports
npm run dev                            # http://localhost:3000  (admin: /login)
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` · `lint` · `test` | Quality gates (`test` runs unit tests and in-memory MongoDB integration tests) |
| `npm run db:local` | Disk-backed local MongoDB for development |
| `npm run db:seed` | Indexes, roles, LGAs, 245 wards, 37 LCDAs (pending verification), site settings |
| `npm run admin:create` | Create or reset (`--reset`) a Super Admin with a one-time password |
| `npm run data:audit` | Phase 1 data audit → `docs/data-audit/audit-report.json` |
| `npm run data:import` | Server-side streaming import (resumable, idempotent) |
| `npm run stats:refresh` | Duplicate scan + analytics snapshot |

## Roles

| Role | Can |
|---|---|
| **Super Admin** | Everything, including settings and other Super Admins |
| **Admin** | Members (including phones, corrections and exports), imports (including commit), analytics, reports, data quality, LCDA verification, content, managing lower roles, audit logs |
| **Data Officer** | View members and phones, correct records, upload and validate imports, resolve data-quality issues, view analytics |
| **Viewer** | Read-only directory (no phone numbers) and analytics |

## Documentation

* [`docs/DATA_AUDIT.md`](docs/DATA_AUDIT.md): Phase 1 audit of the 900,499-row register
* [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): system design, data model, import and search architecture, phase status
* [`docs/IMPORT.md`](docs/IMPORT.md): initial load and later imports
* [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): Vercel + Atlas, environment, backups, monitoring, checklist
* [`docs/SECURITY.md`](docs/SECURITY.md): controls and NDPA responsibilities

## Data handling rules

* The membership file stays **outside** `public/` and is **never committed** (`*.xlsx`, `*.csv` and `.env*` are git-ignored). Do not upload it to Vercel; load it with `npm run data:import` from a controlled machine.
* Member IDs and phone numbers are always strings, so leading zeros are preserved.
* Nothing is invented or silently removed. Values that cannot be normalised with certainty are kept raw and flagged; unusable rows are quarantined for review.
* Every statistic is computed from database records.
