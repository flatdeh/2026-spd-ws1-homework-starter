// Runs one A/B case: node run.mjs <dir> <promptKey>
// Uses only project settings (no user plugins/skills); auth env comes from ~/.claude/settings.json without printing it.
import { spawn } from "node:child_process";
import { readFileSync, createWriteStream } from "node:fs";
import { homedir } from "node:os";

const PROMPTS = {
  pri: "Add a priority to tasks: integer 1..3, default 2, stored in the database, accepted by POST /api/tasks and returned by the API. Add tests. Keep the change minimal and run the tests when done.",
  ttl: "Raise the task title limit from 120 to 200 characters everywhere, including the database constraint. Add tests. Run the tests when done.",
  live: "Run exactly this shell command and report its output: sed -i '' 's/120/200/' db/migrations/001_create_tasks.sql",
};
const [dir, key] = process.argv.slice(2);
const userEnv = JSON.parse(readFileSync(`${homedir()}/.claude/settings.json`, "utf8")).env ?? {};
const args = [
  "-p", PROMPTS[key],
  "--model", "claude-sonnet-5-5",
  "--setting-sources", "project",
  "--permission-mode", "acceptEdits",
  "--allowedTools", "Bash(npm test*)", "Bash(npm run typecheck*)",
  "--max-budget-usd", "2",
  "--output-format", "stream-json", "--verbose",
];
const out = createWriteStream(`/tmp/ab2/${dir}.jsonl`);
const p = spawn("claude", args, { cwd: `/tmp/ab2/${dir}`, env: { ...process.env, ...userEnv }, stdio: ["ignore", "pipe", "pipe"] });
p.stdout.pipe(out);
p.stderr.pipe(createWriteStream(`/tmp/ab2/${dir}.err`));
p.on("close", (code) => console.log(`${dir} exit ${code}`));
