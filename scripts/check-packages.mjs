#!/usr/bin/env node
// Pre-publish gate: pack every library the way it would be published, then check the tarball.
//   publint  - package.json fields point at files that exist and are the right format
//   attw     - TypeScript resolves types correctly from both ESM and CJS
// Run `pnpm build:packages` first.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const out = mkdtempSync(join(tmpdir(), "orelvo-pack-"));
const libs = JSON.parse(execFileSync("pnpm", ["ls", "-r", "--depth", "-1", "--json"], { encoding: "utf8" }))
  .map(({ path }) => ({ path, pkg: JSON.parse(readFileSync(join(path, "package.json"), "utf8")) }))
  .filter(({ pkg }) => pkg.publishConfig?.access === "public");
if (libs.length === 0) throw new Error("no publishable packages found");

const run = (cmd, args) => spawnSync("pnpm", ["exec", cmd, ...args], { encoding: "utf8" });
const failed = [];

for (const { path, pkg } of libs) {
  const dest = mkdtempSync(join(out, "p-"));
  execFileSync("pnpm", ["pack", "--pack-destination", dest], { cwd: path, stdio: "pipe" });
  const tarball = join(dest, readdirSync(dest).find((f) => f.endsWith(".tgz")));
  const files = execFileSync("tar", ["tzf", tarball], { encoding: "utf8" }).split("\n");

  const problems = [];
  if (!files.includes("package/LICENSE")) problems.push("LICENSE is missing from the tarball");
  for (const [cmd, args] of [
    ["publint", ["run", tarball, "--strict"]],
    ["attw", [tarball, "--profile", "node16", "--no-emoji"]],
  ]) {
    const result = run(cmd, args);
    if (result.status !== 0) problems.push(`${cmd}:\n${result.error ?? result.stdout + result.stderr}`);
  }

  console.log(`${problems.length ? "FAIL" : "ok  "} ${pkg.name}`);
  if (problems.length) {
    failed.push(pkg.name);
    console.log(problems.join("\n"));
  }
}

console.log(`\n${libs.length - failed.length}/${libs.length} packages pass`);
process.exit(failed.length ? 1 : 0);
