# Importing membership data

## Initial load of the full register (run once, from a controlled machine)

The 900k-row register must **not** be uploaded to Vercel or through the browser. Run the server-side importer from a secure workstation or server that can reach MongoDB Atlas:

```bash
# 1. point .env.local at the production database (never commit it)
MONGODB_URI="mongodb+srv://…"   MONGODB_DB="apc_lagos_membership"   SESSION_SECRET="…"

# 2. optional: re-run the audit
npm run data:audit -- --file "APC Members Register.xlsx"

# 3. import: validates every row, prints the summary, then asks you to type IMPORT
npm run data:import -- --file "APC Members Register.xlsx"
```

What happens:

1. A SHA-256 checksum is computed. If the same file was already imported, the run stops (override with `--allow-reimport`).
2. **Analysis.** Every row is normalised and validated (see `docs/DATA_AUDIT.md`). Valid rows are staged; unusable rows are quarantined.
3. **Summary.** You see total, importable, quarantined, already-in-database and new counts, plus a breakdown of quality flags.
4. **Confirmation.** You must type `IMPORT`; for unattended runs, pass `--yes`.
5. **Commit.** Records are written in batches of 1,000 with a checkpoint after each batch.
6. **Post-processing.** A duplicate scan and an analytics refresh run, and a final report is printed. A quarantine CSV is written to `reports/output/` if any rows were quarantined; it contains personal data, so store it securely.

**If the process is interrupted** (network loss, Ctrl+C, a reboot), run the same command again. The job resumes from its last checkpoint and can never create duplicate members.

Options:

| Flag | Meaning |
|---|---|
| `--policy skip_existing` (default) | Add new member IDs only; existing records are not touched |
| `--policy update_source` | Also refresh imported fields of existing records; fields corrected by administrators are always preserved |
| `--analyze-only` | Stop after the summary; the job can be confirmed later in the web portal |
| `--yes` | Confirm without prompting |
| `--allow-reimport` | Process a file whose identical contents were already imported |

Measured locally: 900,499 rows in about 15 minutes end to end. Throughput on Atlas depends on cluster tier and network latency.

## Later imports from the web portal

Admin → **Data Import** (permission `imports.create`):

1. **Select** a `.csv` or `.xlsx` file, up to `IMPORT_UPLOAD_MAX_MB` for CSV (default 200 MB) or `IMPORT_XLSX_MAX_MB` for Excel (default 10 MB, because workbooks unpack on the server's temporary disk). It is uploaded in 4 MB parts.
2. **Map columns.** Headers are matched automatically; adjust them if your file uses different names. Only `member_id` is required.
3. **Preview.** The first rows are shown after normalisation, with any issues.
4. **Validate.** Every row is checked in resumable 20-second batches. You can leave the page and resume from Import History.
5. **Review** the summary: new records, existing records, warnings, quarantined rows, missing values.
6. **Confirm.** This needs `imports.commit` (Admin or Super Admin). Choose the policy and tick the confirmation box.
7. **Report.** You see inserted, updated, skipped and quarantined counts and can download the quarantine report. Analytics refresh automatically.

Files above the upload limit should be imported with the CLI above.

## Column expectations

| Field | Notes |
|---|---|
| `member_id` | Required. Read as text. The standard format is `APC` + 12 digits; other formats are accepted and flagged |
| `first_name`, `middle_name`, `last_name` | HTML entities decoded, whitespace trimmed, upper-cased; the raw value is kept |
| `home_phone` | Read as text. Unambiguous fixes (extra `0`, lost `0`, `+234`) are applied and flagged; anything else is kept raw and flagged invalid |
| `state` | Expected `LAGOS`; anything else is flagged |
| `lga` | Matched to the 20 LGAs (common spellings accepted); unknown values are kept and flagged |
| `ward` | Matched to that LGA's ward list; unknown values are kept and flagged |
| `registration_date` | Date cells, `YYYY-MM-DD`, `DD/MM/YYYY` or Excel serial numbers; invalid and future dates are flagged |
