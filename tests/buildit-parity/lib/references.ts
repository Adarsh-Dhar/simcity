import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Inputs, Observation, ReferenceFile } from "./types"

export const REFERENCES_DIR = join(fileURLToPath(new URL("..", import.meta.url)), "references")

export function loadReferenceFiles(dir: string = REFERENCES_DIR): ReferenceFile[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as ReferenceFile)
}

export function loadObservations(dir?: string): Observation[] {
  return loadReferenceFiles(dir).flatMap((f) => f.observations)
}

/** Stable key so `{a:1,b:2}` and `{b:2,a:1}` are the same case. */
export function caseKey(inputs: Inputs | undefined): string {
  const src = inputs ?? {}
  return JSON.stringify(Object.keys(src).sort().map((k) => [k, src[k]]))
}
