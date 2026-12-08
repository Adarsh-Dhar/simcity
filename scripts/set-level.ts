#!/usr/bin/env node
/**
 * pnpm level <n> — set the r/simcity_test community city to a level.
 *
 * The city's state lives in Devvit Redis behind Reddit auth, so this cannot
 * call the API directly. Instead it prints (and copies to the clipboard) the
 * fetch() snippet to paste into the playtest webview's devtools console.
 * The server derives `xp` automatically: leveling up gets the minimum XP
 * required to reach the target; leveling down gets the maximum the target
 * level can hold.
 *
 * For the live subreddit without opening devtools, comment `!level <n>` on
 * any post in r/simcity_test as a moderator (also supports !xp, !simoleons,
 * !citycash, !population).
 */
import { execSync } from "node:child_process"

const n = Number(process.argv[2])
if (!Number.isInteger(n) || n < 1) {
  console.error("usage: pnpm level <n>   e.g. pnpm level 7")
  process.exit(1)
}

const snippet = `fetch('/api/community/admin', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ patch: { level: ${n} } })
}).then(r => r.json()).then(console.log)`

console.log(`Set community city to level ${n} (server auto-sets xp).`)
console.log("\nPaste this into the playtest webview console:\n")
console.log(snippet)
console.log(`\nOr comment \`!level ${n}\` on any r/simcity_test post as a mod.\n`)

try {
  execSync(`printf '%s' ${JSON.stringify(snippet)} | pbcopy`)
  console.log("(snippet copied to clipboard)")
} catch {
  // pbcopy unavailable — snippet is printed above
}
