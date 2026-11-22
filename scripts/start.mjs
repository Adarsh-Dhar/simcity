#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const port = process.env.PORT || '3000'
const hasBuild = existsSync('.next/BUILD_ID')

if (!hasBuild) {
  console.log('[start] No production build found — running `next build` first...')
  const build = spawnSync('next', ['build'], { stdio: 'inherit', shell: true })
  if (build.status !== 0) process.exit(build.status ?? 1)
}

console.log(`[start] Starting Next.js production server on port ${port}...`)
const server = spawnSync('next', ['start', '-p', port], { stdio: 'inherit', shell: true })
process.exit(server.status ?? 0)
