# Deployment (Vercel + MongoDB Atlas)

## 1. MongoDB Atlas

1. Create a **dedicated cluster** in a region close to Lagos (e.g. `eu-west` or `af-south-1`). **M10 or larger** is recommended: the register plus its indexes needs roughly 1–1.5 GB, beyond the 512 MB free tier. Imports also need staging space.
2. Create a database user with `readWrite` on the `apc_lagos_membership` database **only**.
3. Network access: allow Vercel's egress (or `0.0.0.0/0` combined with a strong password and TLS, which Atlas enforces). Also allow the static IP of the machine that runs the initial import.
4. Turn on **Cloud Backups** with point-in-time recovery, daily snapshots and 30-day retention. Test a restore into a separate cluster before go-live, then quarterly.
5. Optionally turn on Atlas encryption at rest with customer-managed keys, and database auditing.

## 2. Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable | Value |
|---|---|
| `MONGODB_URI` | Atlas SRV connection string |
| `MONGODB_DB` | `apc_lagos_membership` |
| `SESSION_SECRET` | 48+ random bytes: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `SESSION_IDLE_MINUTES` | `60` |
| `SESSION_MAX_HOURS` | `12` |
| `NEXT_PUBLIC_SITE_URL` | `https://<your-domain>` |
| `IMPORT_UPLOAD_MAX_MB` | `200` |
| `IMPORT_XLSX_MAX_MB` | `10` (default) |
| `EXPORT_MAX_ROWS` | `250000` |

Secrets never appear in client code. `src/lib/env.ts` validates them at runtime, and they are only read on the server.

## 3. Database initialisation (from a secure machine, not Vercel)

```bash
npm ci
# .env.local contains the production MONGODB_URI etc. Delete it afterwards.
npm run db:seed                                    # indexes, roles, LGAs, wards, LCDAs (pending), settings
npm run admin:create -- --email chair.it@example.org --name "Full Name"   # prints a one-time password
npm run data:import -- --file "APC Members Register.xlsx"                  # see docs/IMPORT.md
```

`npm run db:seed` also creates every database index. Production deployments never build indexes automatically, so run it again after any upgrade that adds indexes.

## 4. Vercel

1. Import the Git repository. The framework preset is Next.js and the build command is `next build`.
2. Add the environment variables above for **Production** (and Preview, pointed at a *separate* staging database, never the real register).
3. Deploy. `maxDuration` is set to 60 s for import slices and 300 s for exports; the Pro plan allows these.
4. Add your custom domain. HSTS, CSP, frame-denial and other security headers are configured in `next.config.ts`.

**Never** commit or upload `*.xlsx` or `*.csv` membership files. `.gitignore` already excludes them. Never place them in `public/`.

## 5. Production checklist

- [ ] `npm run typecheck && npm run lint && npm test && npm run build` pass
- [ ] Atlas backups enabled and a restore tested
- [ ] Super Admin created; the temporary password changed at first sign-in
- [ ] Every other administrator given the least-privileged role that works (Viewer / Data Officer)
- [ ] LCDA reference list verified (Admin → Geographic Explorer → LCDA reference data)
- [ ] Contact details, mission, vision and leadership entered and verified (Settings, News & Content)
- [ ] Public statistics visibility reviewed (Settings → Public statistics)
- [ ] The secretariat has approved use of the party logo (`public/brand/apc-logo.png`, 300×270) or supplied a sharper file
- [ ] Error monitoring connected (below)
- [ ] The local `.env.local` with production credentials deleted from the import machine

## 6. Monitoring and operations

* **Errors:** connect Sentry (`npx @sentry/wizard -i nextjs`) or use Vercel's built-in error and log drains. Server errors already log with context (`console.error`), and the admin error page shows a digest to quote.
* **Uptime:** monitor `/` and `/login` with any uptime service.
* **Audit review:** Super Admins should review Admin → Audit Logs weekly, filtering for *Access denied*, *Sign-in failure* and *Member exports*.
* **Analytics freshness:** snapshots refresh after imports. Use "Refresh statistics" on the dashboard after bulk corrections, or schedule `npm run stats:refresh`.
* **Database maintenance:** sessions, rate-limit counters and staging rows expire through TTL indexes. Quarantined rows and audit logs are kept until you decide otherwise.

## Local development

```bash
npm install
npm run db:local          # terminal 1: local MongoDB on :27027 (data in .mongo-local/)
cp .env.example .env.local   # set MONGODB_URI=mongodb://127.0.0.1:27027/?directConnection=true and SESSION_SECRET
npm run db:seed && npm run admin:create -- --email you@example.org --name "You"
npm run data:import -- --file "APC Members Register.xlsx" --yes
npm run dev               # http://localhost:3000
```
