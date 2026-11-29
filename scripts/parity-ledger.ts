import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { GameDataProvenance } from "../lib/game/dataProvenance"
import { UNVERIFIED_PROVENANCE } from "../lib/game/dataProvenance"

// Parses docs/parity-sources.md into provenance records for the structured
// data files under data/buildit/. The markdown ledger stays the human-readable
// source of truth; these helpers only read it.

export interface LedgerRow {
  /** First cell with backticks stripped (e.g. `vu_tower.cost` or `PORT`). */
  name: string
  status: string
  confidence: string
  sourceUrl: string
  retrieved: string
}

function cells(line: string): string[] {
  return line.split("|").slice(1, -1).map((c) => c.trim())
}

function isSeparator(c: string[]): boolean {
  return c.every((x) => /^:?-+:?$/.test(x))
}

/** All pipe-table blocks of a markdown document. */
function tables(doc: string): { header: string[]; rows: string[][] }[] {
  const out: { header: string[]; rows: string[][] }[] = []
  const lines = doc.split("\n")
  let i = 0
  while (i < lines.length) {
    if (!lines[i].trim().startsWith("|")) {
      i++
      continue
    }
    const block: string[] = []
    let j = i
    while (j < lines.length && lines[j].trim().startsWith("|")) {
      block.push(lines[j])
      j++
    }
    const header = cells(block[0]).map((c) => c.toLowerCase())
    const rows = block.slice(1).map(cells).filter((c) => !isSeparator(c))
    out.push({ header, rows })
    i = j
  }
  return out
}

function sectionOf(doc: string, heading: string): string {
  const start = doc.indexOf(heading)
  if (start < 0) return ""
  const rest = doc.slice(start + heading.length)
  const next = rest.search(/^## /m)
  return next < 0 ? rest : rest.slice(0, next)
}

const URL_RE = /https?:\/\/[^\s|)]+/
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/

/** First URL and first ISO date found inside a ledger cell (source notes embed both). */
function extractUrl(cell: string | undefined): string {
  return cell?.match(URL_RE)?.[0] ?? ""
}
function extractDate(cell: string | undefined): string {
  return cell?.match(DATE_RE)?.[0] ?? ""
}

function sourceTypeFor(url: string, confidence: string): GameDataProvenance["sourceType"] {
  if (confidence === "measured") return "in_game_capture"
  if (/^https?:\/\/(www\.)?(ea\.com|help\.ea\.com|forums\.ea\.com)/.test(url)) return "official"
  if (/^https?:\/\//.test(url)) return "community_reference"
  return "approximation"
}

/** Map a ledger row to a GameDataProvenance record. */
export function provenanceForRow(row: LedgerRow): GameDataProvenance {
  if (row.status !== "sourced" || row.confidence !== "verified") {
    if (row.confidence === "measured") {
      return {
        sourceType: "in_game_capture",
        sourceUrl: row.sourceUrl || undefined,
        observedAt: row.retrieved || undefined,
        confidence: "verified",
      }
    }
    return { ...UNVERIFIED_PROVENANCE }
  }
  const p: GameDataProvenance = {
    sourceType: sourceTypeFor(row.sourceUrl, row.confidence),
    confidence: "verified",
    observedAt: row.retrieved || undefined,
  }
  if (/^https?:\/\//.test(row.sourceUrl)) p.sourceUrl = row.sourceUrl
  return p
}

export interface ParityLedger {
  /** `buildingId.attribute` -> provenance, from the "Base building catalogue" table. */
  buildingAttributes: Map<string, GameDataProvenance>
  /** Constant/catalogue name (first cell, backticks stripped) -> provenance, from audit tables. */
  named: Map<string, GameDataProvenance>
  /** Raw rows of every status-bearing table, for count cross-checks. */
  statusRows: { status: string; confidence: string }[]
}

export function loadParityLedger(root: string = process.cwd()): ParityLedger {
  const doc = readFileSync(join(root, "docs", "parity-sources.md"), "utf8")
  const buildingAttributes = new Map<string, GameDataProvenance>()
  const named = new Map<string, GameDataProvenance>()
  const statusRows: { status: string; confidence: string }[] = []

  for (const t of tables(doc)) {
    const si = t.header.indexOf("status")
    const ci = t.header.indexOf("confidence")
    if (si < 0) continue
    const nameIdx = t.header.findIndex((h) => h === "building attribute" || h === "constant" || h === "name" || h === "value" || h === "system")
    const urlIdx = t.header.findIndex((h) => /url|source/.test(h))
    const retIdx = t.header.findIndex((h) => /retriev|observed|date/.test(h))
    for (const row of t.rows) {
      const status = row[si]
      if (status !== "sourced" && status !== "unsourced") continue
      statusRows.push({ status, confidence: ci >= 0 ? row[ci] : "" })
      const name = nameIdx >= 0 ? row[nameIdx]?.replace(/`/g, "") : ""
      // The URL and retrieval date may live in dedicated columns or embedded
      // in a free-text "Source note"/"Reason" cell; extract them from the row.
      const url = extractUrl(row.slice(urlIdx >= 0 ? urlIdx : 0).join(" ")) || extractUrl(row.join(" "))
      const retrieved = extractDate(row.slice(retIdx >= 0 ? retIdx : 0).join(" ")) || extractDate(row.join(" "))
      const confidence = ci >= 0 ? row[ci] : ""
      const prov = provenanceForRow({ name, status, confidence, sourceUrl: url, retrieved })
      // First cell that looks like `id.attr` belongs to the building ledger.
      const first = row[0]?.replace(/`/g, "") ?? ""
      if (/^[a-z0-9_]+\.(cost|buildTime|footprint|unlockLevel|capacity)$/.test(first)) {
        buildingAttributes.set(first, prov)
      } else if (name && !named.has(name)) {
        named.set(name, prov)
      }
    }
  }
  return { buildingAttributes, named, statusRows }
}

/** Section-scoped lookup used by the exporter: rows inside one `## ` section only. */
export function sectionRows(doc: string, heading: string): LedgerRow[] {
  const section = sectionOf(doc, heading)
  const out: LedgerRow[] = []
  for (const t of tables(section)) {
    const si = t.header.indexOf("status")
    const ci = t.header.indexOf("confidence")
    if (si < 0) continue
    const nameIdx = t.header.findIndex((h) => h === "building attribute" || h === "constant" || h === "name" || h === "system")
    const urlIdx = t.header.findIndex((h) => /url|source/.test(h))
    const retIdx = t.header.findIndex((h) => /retriev|observed|date/.test(h))
    for (const row of t.rows) {
      const status = row[si]
      if (status !== "sourced" && status !== "unsourced") continue
      out.push({
        name: (nameIdx >= 0 ? row[nameIdx] : row[0])?.replace(/`/g, "") ?? "",
        status,
        confidence: ci >= 0 ? row[ci] : "",
        sourceUrl: extractUrl(row.slice(urlIdx >= 0 ? urlIdx : 0).join(" ")) || extractUrl(row.join(" ")),
        retrieved: extractDate(row.slice(retIdx >= 0 ? retIdx : 0).join(" ")) || extractDate(row.join(" ")),
      })
    }
  }
  return out
}
