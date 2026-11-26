#!/usr/bin/env node
// Test_Manifest tooling (Req 23). The exported functions are pure so they can be tested
// without running vitest. The CLI at the bottom wires them to the filesystem and vitest.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs"
import { spawnSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const TEST_FILE_PATTERN = /\.test\.(ts|tsx)$/
export const DB_FILE_PATTERN = /\.db\.test\.(ts|tsx)$/
export const IGNORED_DIRS = new Set(["node_modules", ".next", ".git", ".kiro", "test-results", "coverage", "e2e"])

const toPosix = (p) => p.split(path.sep).join("/")

/** Pure: keep test files from a list of repo-relative paths, normalised, sorted and unique. */
export function selectTestFiles(paths) {
  const set = new Set()
  for (const p of paths) {
    const n = toPosix(p).replace(/^\.\//, "")
    if (n.split("/").some((seg) => IGNORED_DIRS.has(seg))) continue
    if (TEST_FILE_PATTERN.test(n)) set.add(n)
  }
  return [...set].sort()
}

/** Walks `root` and returns every *.test.ts / *.test.tsx file as a repo-relative path. */
export function listTestFiles(root) {
  const found = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(path.join(dir, entry.name))
      } else if (TEST_FILE_PATTERN.test(entry.name)) {
        found.push(path.relative(root, path.join(dir, entry.name)))
      }
    }
  }
  walk(root)
  return selectTestFiles(found)
}

/** Pure: split a manifest into PostgreSQL-backed and pure groups. */
export function groupManifest(manifest) {
  return {
    db: manifest.filter((f) => DB_FILE_PATTERN.test(f)),
    pure: manifest.filter((f) => !DB_FILE_PATTERN.test(f)),
  }
}

/**
 * Pure: diff the manifest against the executed set.
 * `missing` = in manifest, not executed. `unexpected` = executed, not in manifest.
 * `ok` is false when either is non-empty.
 */
export function reconcile(manifest, executed) {
  const m = new Set(manifest)
  const e = new Set(executed)
  const missing = [...m].filter((f) => !e.has(f)).sort()
  const unexpected = [...e].filter((f) => !m.has(f)).sort()
  return { ok: missing.length === 0 && unexpected.length === 0, missing, unexpected }
}

/**
 * Pure: turn a vitest JSON report into executed file paths plus file/test counts.
 * A file counts as skipped when it ran no passed or failed test (all tests skipped/todo).
 */
export function summarizeReport(report, root) {
  const files = []
  const counts = { filesExecuted: 0, filesSkipped: 0, testsExecuted: 0, testsSkipped: 0 }
  for (const result of report.testResults ?? []) {
    const rel = toPosix(path.isAbsolute(result.name) ? path.relative(root, result.name) : result.name)
    files.push(rel)
    const tests = result.assertionResults ?? []
    const ran = tests.filter((t) => t.status === "passed" || t.status === "failed").length
    counts.testsExecuted += ran
    counts.testsSkipped += tests.length - ran
    if (ran > 0 || tests.length === 0) counts.filesExecuted += 1
    else counts.filesSkipped += 1
  }
  return { files: selectTestFiles(files), counts }
}

/** Pure: human-readable result lines. */
export function formatSummary(manifest, result, counts) {
  const lines = [
    `Test_Manifest files: ${manifest.length}`,
    `Files executed: ${counts.filesExecuted}, skipped: ${counts.filesSkipped}`,
    `Tests executed: ${counts.testsExecuted}, skipped: ${counts.testsSkipped}`,
  ]
  if (result.missing.length) {
    lines.push(`FAIL: ${result.missing.length} manifest file(s) were not executed:`)
    for (const f of result.missing) lines.push(`  - ${f}`)
  }
  if (result.unexpected.length) {
    lines.push(`FAIL: ${result.unexpected.length} executed file(s) are not in the manifest:`)
    for (const f of result.unexpected) lines.push(`  + ${f}`)
  }
  if (result.ok) lines.push("OK: executed files match the manifest.")
  return lines.join("\n")
}

function main(argv) {
  const root = process.cwd()
  const manifestPath = path.join(root, "test-results", "test-manifest.json")
  const manifest = listTestFiles(root)
  mkdirSync(path.dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, JSON.stringify({ files: manifest, ...groupCounts(manifest) }, null, 2) + "\n")

  const mode = argv[0] ?? "run"
  if (mode === "list") {
    console.log(manifest.join("\n"))
    return 0
  }

  // Extra args (e.g. --project unit) are passed to vitest. A project filter narrows the
  // expected set to the files that project owns, so reconcile against the matching group.
  const extra = argv.slice(1)
  const reportPath = path.join(root, "test-results", "vitest-report.json")
  if (existsSync(reportPath)) rmSync(reportPath)
  const run = spawnSync(
    "pnpm",
    ["exec", "vitest", "run", "--reporter=default", "--reporter=json", `--outputFile.json=${reportPath}`, ...extra],
    { stdio: "inherit", cwd: root },
  )
  if (!existsSync(reportPath)) {
    console.error("[test-manifest] vitest produced no JSON report.")
    return run.status || 1
  }
  const { files, counts } = summarizeReport(JSON.parse(readFileSync(reportPath, "utf8")), root)
  const groups = groupManifest(manifest)
  const projectIdx = extra.indexOf("--project")
  const project = projectIdx >= 0 ? extra[projectIdx + 1] : undefined
  const expected = project === "db" ? groups.db : project === "unit" ? groups.pure : manifest
  const result = reconcile(expected, files)
  console.log("\n" + formatSummary(expected, result, counts))
  return result.ok ? (run.status ?? 0) : 1
}

function groupCounts(manifest) {
  const g = groupManifest(manifest)
  return { total: manifest.length, pureCount: g.pure.length, dbCount: g.db.length }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)))
}
