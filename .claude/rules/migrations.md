---
paths:
  - "db/migrations/**"
---
<!-- owner: @flatdeh · why: editing an applied migration silently diverges existing DBs from fresh ones · review-by: 2027-03-01 -->

# SQL migrations

- Files are `NNN_snake_case.sql`, applied in filename order by `lib/db.ts`. Next number = highest + 1, zero-padded to 3.
- Never edit or rename an existing file; write a new migration (`alter table ...`). Hooks enforce this for every file tracked in
  git, including shell writes (`sed -i`, `>`); a new migration stays editable until it is committed.
- SQLite: keep `check` constraints in step with the limits in `lib/tasks.ts` (read them there; this rule does not
  restate numbers, so it cannot go stale). SQLite cannot alter a `check`: changing one means a new migration that
  rebuilds the table and copies the rows.
- New columns must be nullable or have a default, so old rows stay valid.
- Verify on a fresh DB: `npm test` (tests open `:memory:` and run all migrations).
