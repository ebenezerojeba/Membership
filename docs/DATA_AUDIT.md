# Phase 1 — Membership Register Data Audit

| | |
|---|---|
| **Source file** | `APC Members Register.xlsx` (59.7 MB, single sheet `members`) |
| **SHA-256** | `bb3ffbbcd5785b2b5b274274d339ae11f4521e371ab58fedf8beb3b8886abf6a` |
| **Audited** | 27 November 2026, with `npm run data:audit` (machine-readable output: [`data-audit/audit-report.json`](data-audit/audit-report.json)) |
| **Method** | Streaming read of every row through the same normalisation rules the importer uses. The source file was not modified. |

> **Note on the file:** the brief referred to `./APC_Members_Register.csv`, but the project folder contains only the original workbook `APC Members Register.xlsx`. The audit and the initial import read the workbook directly (streamed). The importer accepts the CSV equally if it is produced later.

## 1. Headers

The sheet's headers exactly match the expected schema, in order:

`member_id, first_name, middle_name, last_name, home_phone, state, lga, ward, registration_date`

## 2. Volume

| Measure | Count |
|---|---:|
| Data rows (excluding header) | **900,499** |
| Blank rows | 0 |
| Rows importable as membership records | **900,499** (100%) |
| Rows that had to be quarantined | 0 |
| Complete records (every required field present and usable) | **890,769** (98.92%) |
| Incomplete records | 9,730 (1.08%), all because of an unusable phone number |

## 3. Member IDs

* All 900,499 IDs are **unique** and stored as text cells; none was converted to a number.
* All follow one format: `APC` + 12 digits. The digits encode location: `APC | 24 | LL | WW | NNNNNN`, where `24` = Lagos, `LL` = LGA code (01–20, alphabetical), `WW` = ward code within the LGA, and `NNNNNN` = a sequence number.
* The LGA code in the ID agrees with the `lga` column on **100%** of rows.
* The ward code in the ID disagrees with the `ward` column on **7 rows** (5 wards: Isale Odo, Afolabi Alasia Str., Ibeju I, Ibeju II, Kayode/Fadeyi). These are flagged `id_ward_mismatch` for review; the data is not changed.

## 4. Missing values

| Column | Missing | |
|---|---:|---|
| middle_name | 83,351 | 9.26%. Optional; does not make a record incomplete |
| all other columns | 0 | |

## 5. Duplicates

| Check | Result |
|---|---|
| Duplicate member IDs | **0** |
| Exact duplicate rows | **0** |
| Same first name + last name + phone under *different* IDs (possible double registration) | **7 pairs (14 records)**, flagged `possible_duplicate_person` |
| Phone numbers shared by more than one record | **241 numbers (482 records)**, flagged `shared_phone` (often family members) |

Nothing is merged or deleted automatically; Admin → Data Quality lists every group for human review.

## 6. Phone numbers (`home_phone`)

Nigerian mobile format: `0` + `7|8|9` + `0|1` + 8 digits.

| Class | Records | Handling |
|---|---:|---|
| Valid as recorded | 875,296 (97.20%) | — |
| Extra leading zero (e.g. `008170…`) | 15,115 | Normalised to `08170…`; raw value kept; flag `phone_extra_leading_zero` |
| Leading zero lost (number stored as a numeric cell) | 358 | `0` restored; raw value kept; flag `phone_missing_leading_zero` |
| Invalid (too short, too long, wrong prefix) | 9,730 (1.08%) | Kept raw, normalised phone left empty; flag `invalid_phone`; record marked incomplete |

947 phone cells were stored as numbers rather than text in the workbook. This is why some lost their leading zero.

## 7. Registration dates

* Every value is a real date cell. There are **0 invalid** and **0 future** dates.
* Range: **23 Jul 2025 → 24 Oct 2026**.
* Distribution: Jul 2025 59 · Dec 2025 31 · **Jan 2026 679,312** · **Feb 2026 212,464** · Mar 2026 13 · Apr 2026 8,526 · May 2026 91 · Jul 2026 2 · Oct 2026 1.
* Dates are stored as UTC calendar dates (midnight), so they do not shift with time zones.

## 8. Geography

| Measure | Result |
|---|---|
| States | 1, `LAGOS` (all rows) |
| LGAs | **20**, exactly the 20 constitutional LGAs of Lagos State |
| LGA/ward pairs | **245**, matching INEC's 245 registration areas for Lagos State |
| Spelling variants of the same LGA or ward | none found |
| Probable typo | Ikorodu ward 13 is recorded as `IJEDE J` (ward 14 is `IJEDE II`). Kept as recorded; flag it for the secretariat |

**LCDAs:** the register has **no LCDA column**, so no member is assigned to an LCDA. The brief mentions "57 LCDAs", but Lagos has **20 LGAs + 37 LCDAs = 57 councils**. The platform seeds the 37 LCDAs with their commonly published parent LGAs as **pending verification**. They appear publicly only after an administrator verifies them (Admin → Geographic Explorer → LCDA reference data).

## 9. Text quality

| Issue | Records | Handling |
|---|---:|---|
| HTML-escaped text from the source system (`&#039;` in names, `&amp;` in 3 ward names) | 9,825 | Decoded (`O'NEIL`, `MARINE RD. & ENVIRONS`); raw value kept; flag `html_entities_decoded` |
| Unusual characters in names (digits, commas, backticks, e.g. `,MUDASHIRU`) | 130 | Kept as recorded; flag `name_invalid_characters` for review |
| Spreadsheet formulas instead of values (rows 747,082 and 830,469) | 2 | Formula text kept; flag `formula_cell` |
| Lower/mixed case in name fields | ~4,400 values | Normalised to upper case (the register's convention); raw kept |
| Leading/trailing/double spaces | 55 | Trimmed; raw kept |

## 10. Rules applied (and what was *not* done)

* `member_id` and `home_phone` are always read as **text**, so leading zeros are preserved.
* **Nothing was invented.** A value is normalised only when the correction is unambiguous (see §6 and §9). Otherwise the raw value is kept, the field is flagged, and the normalised field stays empty.
* **Nothing was silently removed.** Rows that cannot be keyed (no member ID, or a duplicate ID within one file) are quarantined with their raw data. This register had none.
* Every record keeps the raw source values that normalisation changed (`source.raw`) and its source row number. Administrator corrections are stored separately, in `corrections[]` and `correctedFields[]`.

## 11. Import outcome

The register was imported with the server-side importer (`npm run data:import`):

| | |
|---|---:|
| Inserted | **900,499** |
| Quarantined | 0 |
| End-to-end time (local MongoDB, single machine) | 928 s (≈970 rows/s, including full validation and staging) |
| Analytics snapshot over all records | ≈9 s |
