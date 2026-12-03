// owner: @flatdeh · why: hooks are code; a regex change must not silently open a bypass the review found · review-by: 2027-03-01
import { describe, expect, it, vi } from "vitest";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(__dirname, "../..");
// Each case spawns node + git; under load (A/B: 8 agents in parallel) the default 5 s timeout flaked once.
vi.setConfig({ testTimeout: 30_000 });
const hook = (name: string) => join(root, ".claude/hooks", `${name}.mjs`);

function run(name: string, payload: unknown, cwd = root) {
  const r = spawnSync("node", [hook(name)], {
    input: JSON.stringify(payload),
    env: { ...process.env, CLAUDE_PROJECT_DIR: cwd },
    encoding: "utf8",
  });
  return { code: r.status, stderr: r.stderr };
}

interface Case {
  hook: string;
  expect: number;
  name: string;
  payload: unknown;
}
const cases: Case[] = JSON.parse(readFileSync(join(root, "docs/ai/hook-payloads/cases.json"), "utf8"));

describe("PreToolUse hooks", () => {
  for (const c of cases) {
    it(`${c.hook}: ${c.name} → exit ${c.expect}`, () => {
      const r = run(c.hook, c.payload);
      expect(r.code).toBe(c.expect);
      if (c.expect === 2) expect(r.stderr).toMatch(/^BLOCKED: /);
    });
  }
});

describe("check-migrations (PostToolUse backstop)", () => {
  function repo() {
    const dir = mkdtempSync(join(tmpdir(), "hook-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: dir });
    git("init", "-q");
    mkdirSync(join(dir, "db/migrations"), { recursive: true });
    writeFileSync(join(dir, "db/migrations/001_a.sql"), "create table t (id integer);\n");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "init");
    return dir;
  }
  const payload = { tool_name: "Bash", tool_input: { command: "true" } };

  it("passes when applied migrations match HEAD", () => {
    expect(run("check-migrations", payload, repo()).code).toBe(0);
  });

  it("passes when only a new untracked migration was added", () => {
    const dir = repo();
    writeFileSync(join(dir, "db/migrations/002_b.sql"), "alter table t add column x integer;\n");
    expect(run("check-migrations", payload, dir).code).toBe(0);
  });

  it("fails with a restore hint when an applied migration was modified", () => {
    const dir = repo();
    writeFileSync(join(dir, "db/migrations/001_a.sql"), "create table t (id integer, y text);\n");
    const r = run("check-migrations", payload, dir);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("git checkout HEAD -- db/migrations/001_a.sql");
  });
});
