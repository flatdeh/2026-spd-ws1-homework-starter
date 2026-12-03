// owner: @flatdeh · why: backstop for whatever protect-migrations.mjs fails to parse (e.g. an unusual Bash command) · review-by: 2027-03-01
// PostToolUse hook (Bash|Edit|Write|MultiEdit|NotebookEdit). After the tool ran, fail loudly (exit 2, stderr shown
// to the model) if any applied (tracked) migration differs from HEAD.
import { appendFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
let tool = "";
try {
  tool = JSON.parse(readFileSync(0, "utf8")).tool_name ?? "";
} catch {}

let out = "";
try {
  out = execFileSync("git", ["diff", "--name-status", "HEAD", "--", "db/migrations"], { cwd: root, encoding: "utf8" });
} catch {
  process.exit(0); // not a git repo / no HEAD: nothing to compare against
}
const changed = out
  .split("\n")
  .filter(Boolean)
  .map((l) => l.split("\t"))
  .filter(([status]) => /^[MDR]/.test(status))
  .map((parts) => parts[1]);

if (changed.length > 0) {
  try {
    appendFileSync(resolve(root, ".claude/hooks/protect-migrations.log"), `${new Date().toISOString()} post:${tool} ${changed.join(",")} -> exit 2\n`);
  } catch {}
  console.error(
    `BLOCKED: applied migration(s) changed: ${changed.join(", ")}. Applied migrations are immutable. ` +
      `Restore with \`git checkout HEAD -- ${changed.join(" ")}\` and put the change in a NEW numbered migration.`,
  );
  process.exit(2);
}
process.exit(0);
