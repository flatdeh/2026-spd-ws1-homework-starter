// owner: @flatdeh · why: editing an applied migration diverges existing databases from fresh ones; review found Bash writes bypassed the Edit-only matcher · review-by: 2027-03-01
// PreToolUse hook (Edit|Write|MultiEdit|NotebookEdit|Bash). Exit 2 blocks the call; stderr is the reason.
// "Applied" = tracked in git. New, untracked migrations stay editable. Paths compare case-insensitively.
import { appendFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, relative, sep } from "node:path";

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
let payload;
try {
  payload = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0); // unreadable payload: do not block
}
const tool = payload.tool_name ?? "";
const input = payload.tool_input ?? {};

function block(what, msg) {
  try {
    appendFileSync(resolve(root, ".claude/hooks/protect-migrations.log"), `${new Date().toISOString()} ${tool} ${what} -> exit 2\n`);
  } catch {}
  console.error(`BLOCKED: ${msg}`);
  process.exit(2);
}

function trackedMigrations() {
  try {
    const out = execFileSync("git", ["ls-files", "--", "db/migrations"], { cwd: root, encoding: "utf8" });
    return new Set(out.split("\n").filter(Boolean).map((f) => f.toLowerCase()));
  } catch {
    return null; // not a git repo: fall back to "everything under db/migrations is applied"
  }
}

if (tool === "Bash") {
  // Redirects to /dev/null and fd duplications (2>&1) are not writes.
  const cmd = String(input.command ?? "").replace(/\d*>>?\s*\/dev\/null/g, " ").replace(/\d*>&\d/g, " ");
  const writes = (s) =>
    />/.test(s) || // any remaining redirect
    /\b(sed|perl)\b.*\s-\w*i/.test(s) || // in-place edit
    /\b(tee|rm|mv|cp|truncate|dd|install|ln)\b/.test(s) ||
    /\bgit\s+(checkout|restore|rm|mv)\b/.test(s);
  // A/B finding: blocking every write that merely mentions "migrations" also stopped agents creating a NEW
  // migration via heredoc, editing .claude/rules/migrations.md, or reading 002 while writing 003 in one command.
  // So check each command segment that writes: block only if it names an applied (tracked) file, globs the
  // folder, or targets the folder itself. check-migrations.mjs (PostToolUse) catches what slips by.
  const tracked = trackedMigrations();
  const appliedNames = tracked === null ? [] : [...tracked].map((f) => f.split("/").pop());
  let inMigrationsDir = false;
  let hit = false;
  for (const seg of cmd.toLowerCase().split(/\n|;|&&|\|\|?/)) {
    if (/^\s*cd\s+\S*migrations\/?\s*$/.test(seg)) inMigrationsDir = true;
    if (!writes(seg)) continue;
    const namesApplied = tracked === null ? /migrations\//.test(seg) : appliedNames.some((n) => seg.includes(n));
    const globsFolder = /migrations\/[^\s'"]*[*?[]/.test(seg) || (inMigrationsDir && /(^|\s)[^\s'"]*[*?[][^\s'"]*\.sql\b/.test(seg));
    const targetsFolder = /db\/migrations\/?(?=$|[\s'")])/.test(seg) && /\b(rm|mv|cp|ln|git\s+(rm|mv|checkout|restore))\b/.test(seg);
    if (namesApplied || globsFolder || targetsFolder) hit = true;
  }
  if (hit) {
    block(
      JSON.stringify(cmd.slice(0, 120)),
      "this shell command writes to an applied migration in db/migrations/. Applied (git-tracked) migrations are immutable; put the change in a NEW numbered migration (see the add-migration skill). Read-only commands (cat, ls, grep) are fine.",
    );
  }
  process.exit(0);
}

const target = input.file_path ?? input.notebook_path;
if (!target) process.exit(0);
const rel = relative(root, resolve(root, target)).split(sep).join("/").toLowerCase();
if (!rel.startsWith("db/migrations/")) process.exit(0);

const tracked = trackedMigrations();
if (tracked === null || tracked.has(rel)) {
  block(rel, `${rel} is an applied migration (tracked in git) and is immutable. Add a new numbered file in db/migrations/ instead (see the add-migration skill).`);
}
process.exit(0);
