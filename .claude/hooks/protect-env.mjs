// owner: @flatdeh · why: secrets live in .env*; review found Read-only deny rules missed `cat .env` via Bash and the Grep tool · review-by: 2027-03-01
// PreToolUse hook (Read|Grep|Glob|Bash). Exit 2 blocks access to .env / .env.* files; .env.example is allowed.
import { readFileSync } from "node:fs";

let payload;
try {
  payload = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}
const tool = payload.tool_name ?? "";
const input = payload.tool_input ?? {};

// `.env` or `.env.<suffix>` as a path segment, except `.env.example`.
const ENV = /(^|[\s/'"=<:(])\.env(\.(?!example(?![\w.-]))[\w.-]+)?(?=$|[\s'";|&)>*])/;

const subjects =
  tool === "Bash"
    ? [String(input.command ?? "")]
    : [input.file_path, input.path, input.pattern && tool === "Glob" ? input.pattern : undefined, input.glob].filter(Boolean).map(String);

if (subjects.some((s) => ENV.test(s))) {
  console.error("BLOCKED: .env files hold secrets and are off-limits to agents. Use .env.example for the variable names.");
  process.exit(2);
}
process.exit(0);
