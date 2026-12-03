// owner: @flatdeh · why: hook evidence must be reproducible, not hand-typed · review-by: 2027-03-01
// Usage: node docs/ai/hook-payloads/make-evidence.mjs > docs/ai/hook-evidence-manual.md
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const cases = JSON.parse(readFileSync("docs/ai/hook-payloads/cases.json", "utf8"));
const out = [];
out.push(`Generated ${new Date().toISOString()} on ${process.platform}, node ${process.version}, commit ${spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim()}.`, "");
for (const c of cases) {
  const input = JSON.stringify(c.payload);
  const r = spawnSync("node", [`.claude/hooks/${c.hook}.mjs`], { input, encoding: "utf8" });
  const ok = r.status === c.expect ? "as expected" : `UNEXPECTED (wanted ${c.expect})`;
  out.push(`### ${c.hook}: ${c.name}`, "", "```text", `$ echo '${input}' | node .claude/hooks/${c.hook}.mjs`);
  if (r.stderr.trim()) out.push(r.stderr.trim());
  out.push(`exit code: ${r.status} (${ok})`, "```", "");
}
console.log(out.join("\n"));
