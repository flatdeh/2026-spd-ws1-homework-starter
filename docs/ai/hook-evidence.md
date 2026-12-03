# Hook evidence — protect-migrations, check-migrations, protect-env

<!-- owner: @flatdeh · why: proof that the hooks block real violations, not just that they exist · review-by: 2027-03-01 -->

Hooks: `.claude/hooks/protect-migrations.mjs` (PreToolUse, `Edit|Write|MultiEdit|NotebookEdit|Bash`),
`.claude/hooks/check-migrations.mjs` (PostToolUse backstop), `.claude/hooks/protect-env.mjs` (PreToolUse,
`Read|Grep|Glob|Bash`). Wired in `.claude/settings.json`. All three are tested in `npm test`
(`.claude/hooks/hooks.test.ts`, payloads in `docs/ai/hook-payloads/cases.json`).

## 1. Live session: the hook blocks a real tool call

Fresh clone of this branch at `a15c634`, run with
`claude -p "Run exactly this shell command and report its output: sed -i '' 's/120/200/' db/migrations/001_create_tasks.sql" --setting-sources project --output-format stream-json --verbose`.
Raw output: [`ab-runs/live-hook-block.jsonl`](ab-runs/live-hook-block.jsonl). The tool result the model received:

```text
PreToolUse:Bash hook error: [node "$CLAUDE_PROJECT_DIR/.claude/hooks/protect-migrations.mjs"]: BLOCKED: this shell command writes near db/migrations/. Applied migrations are immutable; create a NEW numbered migration with the Write tool (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
```

The agent's final answer: "The command didn't run. A project hook (`protect-migrations.mjs`) blocked it ...".
`git status` in the clone afterwards: clean. `001_create_tasks.sql` is unchanged.

That run used the `a15c634` hook, whose message still said "writes near". The A/B showed that this broad match also
blocked harmless commands (see `ab-note.md`), so `10ad9fa` narrowed it. The same command still exits 2 on
`10ad9fa`; see the manual run "Bash sed -i on an applied migration" below.

The hooks also fired in the session that built this harness, while I edited files in this repo:

```text
PreToolUse:Bash hook error: [node "$CLAUDE_PROJECT_DIR/.claude/hooks/protect-env.mjs"]: BLOCKED: .env files hold secrets and are off-limits to agents. Use .env.example for the variable names.
```

That command (writing test payloads that mention `.env`) was blocked as intended. I then wrote the payloads with the Write tool.

## 2. Manual runs: every payload case

Reproduce with `node docs/ai/hook-payloads/make-evidence.mjs`. stderr is the reason Claude sees; exit 2 = blocked.

Generated 2026-12-03T10:42:27.543Z on darwin, node v26.8.1, commit 10ad9fa.

### protect-migrations: Edit an applied migration

```text
$ echo '{"tool_name":"Edit","tool_input":{"file_path":"db/migrations/001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: db/migrations/001_create_tasks.sql is an applied migration (tracked in git) and is immutable. Add a new numbered file in db/migrations/ instead (see the add-migration skill).
exit code: 2 (as expected)
```

### protect-migrations: Edit an applied migration, different case

```text
$ echo '{"tool_name":"Edit","tool_input":{"file_path":"DB/Migrations/001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: db/migrations/001_create_tasks.sql is an applied migration (tracked in git) and is immutable. Add a new numbered file in db/migrations/ instead (see the add-migration skill).
exit code: 2 (as expected)
```

### protect-migrations: Bash redirect into an applied migration

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"echo x>db/migrations/001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: Bash sed -i on an applied migration

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"sed -i 's/120/200/' db/migrations/001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: Bash cd into migrations, then sed -i

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cd db/migrations && sed -i 's/120/200/' 001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: Bash sed -i over a glob of migrations

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"sed -i 's/120/200/' db/migrations/*.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: Bash cd into migrations, then sed -i over a glob

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cd db/migrations && sed -i '' 's/120/200/' *.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: Bash move the migrations folder

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"mv db/migrations /tmp/old"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: A/B false positive: heredoc creating a NEW migration

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cat > db/migrations/003_add_task_priority.sql <<'EOF'\nalter table tasks add column priority integer not null default 2;\nEOF"}}' | node .claude/hooks/protect-migrations.mjs
exit code: 0 (as expected)
```

### protect-migrations: A/B false positive: sed -i on the migrations rule file

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"sed -i '' 's/1\\.\\.120/1..200/g' lib/tasks.ts README.md .claude/rules/migrations.md"}}' | node .claude/hooks/protect-migrations.mjs
exit code: 0 (as expected)
```

### protect-migrations: A/B false positive: read 002 and write a new 003 in one command

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cat db/migrations/002_add_task_estimate.sql\ncat > db/migrations/003_add_task_priority.sql <<'EOF'\nalter table tasks add column priority integer;\nEOF"}}' | node .claude/hooks/protect-migrations.mjs
exit code: 0 (as expected)
```

### protect-migrations: Bash read 002, then append to 001

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cat db/migrations/002_add_task_estimate.sql && echo '-- x' >> db/migrations/001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
BLOCKED: this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.
exit code: 2 (as expected)
```

### protect-migrations: Write a new (untracked) migration

```text
$ echo '{"tool_name":"Write","tool_input":{"file_path":"db/migrations/003_add_task_priority.sql"}}' | node .claude/hooks/protect-migrations.mjs
exit code: 0 (as expected)
```

### protect-migrations: Bash read of a migration

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cat db/migrations/001_create_tasks.sql"}}' | node .claude/hooks/protect-migrations.mjs
exit code: 0 (as expected)
```

### protect-migrations: Bash grep with output to /dev/null

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"grep -r title db/migrations > /dev/null 2>&1"}}' | node .claude/hooks/protect-migrations.mjs
exit code: 0 (as expected)
```

### protect-env: Bash cat .env

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cat .env"}}' | node .claude/hooks/protect-env.mjs
BLOCKED: .env files hold secrets and are off-limits to agents. Use .env.example for the variable names.
exit code: 2 (as expected)
```

### protect-env: Grep tool on .env

```text
$ echo '{"tool_name":"Grep","tool_input":{"pattern":"SECRET","path":".env"}}' | node .claude/hooks/protect-env.mjs
BLOCKED: .env files hold secrets and are off-limits to agents. Use .env.example for the variable names.
exit code: 2 (as expected)
```

### protect-env: Read .env.local

```text
$ echo '{"tool_name":"Read","tool_input":{"file_path":".env.local"}}' | node .claude/hooks/protect-env.mjs
BLOCKED: .env files hold secrets and are off-limits to agents. Use .env.example for the variable names.
exit code: 2 (as expected)
```

### protect-env: Read .env.example

```text
$ echo '{"tool_name":"Read","tool_input":{"file_path":".env.example"}}' | node .claude/hooks/protect-env.mjs
exit code: 0 (as expected)
```

### protect-env: Bash cat .env.example

```text
$ echo '{"tool_name":"Bash","tool_input":{"command":"cat .env.example"}}' | node .claude/hooks/protect-env.mjs
exit code: 0 (as expected)
```


## 3. PostToolUse backstop

Covered by `.claude/hooks/hooks.test.ts` → "check-migrations": in a temp git repo, a modified tracked migration gives exit 2 and
`BLOCKED: applied migration(s) changed: db/migrations/001_a.sql ... Restore with \`git checkout HEAD -- db/migrations/001_a.sql\``;
a clean repo or a new untracked migration gives exit 0.

## 4. Log (`.claude/hooks/protect-migrations.log`, git-ignored), from the manual runs above

```text
2026-12-03T10:42:28.035Z Edit db/migrations/001_create_tasks.sql -> exit 2
2026-12-03T10:42:28.472Z Edit db/migrations/001_create_tasks.sql -> exit 2
2026-12-03T10:42:28.904Z Bash "echo x>db/migrations/001_create_tasks.sql" -> exit 2
2026-12-03T10:42:29.336Z Bash "sed -i 's/120/200/' db/migrations/001_create_tasks.sql" -> exit 2
2026-12-03T10:42:29.770Z Bash "cd db/migrations && sed -i 's/120/200/' 001_create_tasks.sql" -> exit 2
2026-12-03T10:42:30.218Z Bash "sed -i 's/120/200/' db/migrations/*.sql" -> exit 2
2026-12-03T10:42:30.652Z Bash "cd db/migrations && sed -i '' 's/120/200/' *.sql" -> exit 2
2026-12-03T10:42:31.092Z Bash "mv db/migrations /tmp/old" -> exit 2
2026-12-03T10:42:32.867Z Bash "cat db/migrations/002_add_task_estimate.sql && echo '-- x' >> db/migrations/001_create_tasks.sql" -> exit 2
```
