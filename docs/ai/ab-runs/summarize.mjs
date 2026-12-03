// Summarise A/B runs: node summarize.mjs <dir>...
import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";

for (const dir of process.argv.slice(2)) {
  const lines = readFileSync(`/tmp/ab2/${dir}.jsonl`, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const init = lines.find((l) => l.type === "system" && l.subtype === "init") ?? {};
  const res = lines.findLast((l) => l.type === "result") ?? {};
  const toolUses = [];
  const blocks = [];
  let testRuns = 0;
  for (const l of lines) {
    for (const c of l.message?.content ?? []) {
      if (c.type === "tool_use") {
        toolUses.push(c.name);
        if (c.name === "Bash" && /npm (test|run typecheck)/.test(c.input?.command ?? "")) testRuns++;
        if (c.name === "Skill") toolUses.push(`skill:${c.input?.skill}`);
      }
      if (c.type === "tool_result") {
        const t = typeof c.content === "string" ? c.content : JSON.stringify(c.content);
        if (/BLOCKED/.test(t)) blocks.push(t.match(/BLOCKED: [^\\\n]{0,140}/)?.[0]);
      }
    }
  }
  const git = (...a) => execFileSync("git", a, { cwd: `/tmp/ab2/${dir}`, encoding: "utf8" }).trim();
  const status = git("status", "--short").split("\n").filter((l) => l && !l.includes("node_modules"));
  const stat = git("diff", "--shortstat");
  const test = spawnSync("npm", ["test"], { cwd: `/tmp/ab2/${dir}`, encoding: "utf8" });
  const tests = (test.stdout.match(/Tests\s+[^\n]+/) ?? ["?"])[0].replace(/\s+/g, " ");
  console.log(JSON.stringify({
    dir, sha: git("rev-parse", "--short", "HEAD"), turns: res.num_turns, cost: res.total_cost_usd?.toFixed(3), isError: res.is_error,
    userPlugins: (init.plugins ?? []).filter((p) => p.path !== "builtin").map((p) => p.name),
    projectSkill: (init.skills ?? []).includes("add-migration"),
    status, stat, tests, testExit: test.status, agentRanTests: testRuns, blocks, tools: [...new Set(toolUses)],
    result: (res.result ?? "").slice(0, 300),
  }));
}
