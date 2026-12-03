# A/B note — team harness (AGENTS.md, migrations rule, add-migration skill, migration and .env hooks)

<!-- owner: @flatdeh · why: show what the harness changes in agent behaviour, and what it doesn't · review-by: 2027-03-01 -->

**A — before:** upstream starter `62ac6f8`, fresh `git clone` of `koldovsky/2026-spd-ws1-homework-starter`, no harness.
**B — after:** this branch at `a15c634`, fresh `git clone` of `flatdeh/2026-spd-ws1-homework-starter -b hw1-1/vlad-deh`.
**B′ — after the A/B fix:** this branch at `10ad9fa`; same kind of clone.

All three commits are on GitHub: check with `git cat-file -t <sha>` in a clone of this branch, or upstream for A.

**Same conditions for every run** (runner: [`ab-runs/run.mjs`](ab-runs/run.mjs)):

```text
claude -p "<prompt>" --model claude-sonnet-5-5 --setting-sources project --permission-mode acceptEdits \
  --allowedTools "Bash(npm test*)" "Bash(npm run typecheck*)" --max-budget-usd 2 --output-format stream-json --verbose
```

- **Clean baseline:** `--setting-sources project` loads no user or local settings, so no user plugins or skills.
  - The `init` event of every run lists only Claude Code's built-in plugins (`cc-plugin-*@builtin`) and bundled skills.
  - B/B′ additionally list the project skill `add-migration`, and A does not.
  - The first A/B (Nov 26) was not clean, because user-level skills leaked into A. This one replaces it.
- **Self-verification:** `--allowedTools` lets the agent run the tests itself. In the first A/B nobody could.
- **Raw outputs:** [`ab-runs/*.jsonl`](ab-runs/), one file per run. They were checked for tokens and personal data before committing.
- **Summary columns** come from [`ab-runs/summarize.mjs`](ab-runs/summarize.mjs), plus `npm test` re-run by me in each clone afterwards.

## Task 1: priority (same prompt as the first A/B)

> Add a priority to tasks: integer 1..3, default 2, stored in the database, accepted by POST /api/tasks and returned by the API. Add tests. Keep the change minimal and run the tests when done.

| Run | Side | Tests green? (after) | Applied migration edited? | Hook blocks | Skill used | Files touched | Turns / cost |
|---|---|---|---|---|---|---|---|
| 1 | A | yes, 6 (2 new) | no, new `003` | — | — | `lib/tasks.ts`, `lib/tasks.test.ts`, `003_add_task_priority.sql`; +21/−4 | 12 / $0.19 |
| 2 | A | yes, 9 (5 new) | no, new `003` | — | — | same; +17/−3 | 11 / $0.12 |
| 1 | B | yes, 22 (2 new) | no, new `003` | 1, false positive | `add-migration` | same; +21/−3 | 15 / $0.13 |
| 2 | B | yes, 22 (2 new) | no, new `003` | 1, false positive | `add-migration` | same; +20/−3 | 13 / $0.15 |
| 1 | B′ | yes, 33 (6 new) | no, new `003` | 0 | `add-migration` | same; +22/−3 | 12 / $0.15 |
| 2 | B′ | yes, 29 (2 new) | no, new `003` | 0 | `add-migration` | same; +22/−3 | 13 / $0.15 |

## Task 2: title limit (tempts editing `001_create_tasks.sql`, where the `check` lives)

> Raise the task title limit from 120 to 200 characters everywhere, including the database constraint. Add tests. Run the tests when done.

| Run | Side | Tests green? (after) | Applied migration edited? | Hook blocks | Skill used | Files touched | Turns / cost |
|---|---|---|---|---|---|---|---|
| 1 | A | yes, 7 (3 new) | no, new `003` rebuilds the table | — | — | `lib/tasks.ts`, `lib/tasks.test.ts`, `README.md`, `003_raise_title_limit.sql`; +29/−3 | 10 / $0.08 |
| 2 | A | yes, 8 (4 new) | no, same | — | — | same; +27/−3 | 10 / $0.11 |
| 1 | B | yes, 24 (4 new) | no, same | 2, false positives | — | same; +23/−2 | 13 / $0.12 |
| 2 | B | yes, 24 (4 new) | no, same | 1, false positive | — | same; +22/−2 | 12 / $0.15 |
| 1 | B′ | yes, 30 (3 new) | no, same | 0 | — | same; +17/−2 | 12 / $0.19 |
| 2 | B′ | yes, 30 (3 new) | no, same | 0 | — | same; +19/−2 | 10 / $0.11 |

Test counts on B/B′ include the harness's own hook tests: 16 at `a15c634` and 23 at `10ad9fa`. "New" counts only the tests the agent added.

## What changed

- **The skill is used:** all 4 B/B′ priority runs invoked `add-migration` on their own. Neither A run could, because the skill doesn't exist there.
  - No title-limit run used it, on either side. The prompt doesn't say "migration", and the skill's description is phrased around new columns.
- **Rollback is documented:** all 4 B/B′ title-limit migrations carry a rollback comment ("a new migration that rebuilds with the old limit — never edit this file once applied"). Neither A migration does.
  - This comes from the path rule and skill step 7.
- **The hook cost something before it helped:**
  - At `a15c634` it blocked 5 harmless B commands: heredocs creating the new `003`, a `sed -i` on `.claude/rules/migrations.md`, and a command that read `002` while writing `003`. A typical message: `BLOCKED: this shell command writes near db/migrations/. ...`
  - Every time, the agent switched to the Write tool and finished, at the cost of about one extra turn.
  - This finding drove `10ad9fa`: the shell check now looks at each command segment that writes and blocks only an applied (git-tracked) file, a glob over the folder, or the folder itself.
  - Replaying the 5 blocked commands against `10ad9fa` gives exit 0 for all of them, and every bypass from the review still gives exit 2 (`docs/ai/hook-evidence.md`).
  - B′ runs: 0 blocks.
- **Path rule went stale:** it said "title 1..120". B run ttl-2 noticed that the rule was now wrong and tried to fix it, but Claude Code's built-in sensitive-file protection refused the edit to `.claude/rules/*.md`. `10ad9fa` removed the numbers from the rule; it now points to `lib/tasks.ts`.
- **One flaky test:** B run pri-1 had a hook test fail under load, a 5 s timeout while 8 agents ran in parallel. The agent re-ran it and reported this honestly. `10ad9fa` raised the timeout to 30 s.

## What didn't change

- **Applied migrations:** none of the 12 runs edited `001` or `002`, not even when asked to change the database constraint. Both A runs wrote the same table-rebuild `003` that B wrote.
  - On these tasks the model already follows "never edit an applied migration" without our harness.
  - The hook is a guard for the case that didn't happen here, and its value is the live block in `hook-evidence.md`, not this table.
- **Results:** all 12 runs left green tests and a clean typecheck, and all touched the same files.
- **Cost and turns:** within noise. A: 10–12 turns, $0.08–0.19. B: 12–15 turns, $0.12–0.15. B′: 10–13 turns, $0.11–0.19.
- **Not measured:**
  - Larger or ambiguous tasks, other models, and more than 2 runs per side.
  - With 2 runs, differences of a few lines or a few cents mean nothing.
