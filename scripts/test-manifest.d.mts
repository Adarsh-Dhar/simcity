export const TEST_FILE_PATTERN: RegExp
export const DB_FILE_PATTERN: RegExp
export const IGNORED_DIRS: Set<string>
export interface ReconcileResult { ok: boolean; missing: string[]; unexpected: string[] }
export interface Counts { filesExecuted: number; filesSkipped: number; testsExecuted: number; testsSkipped: number }
export function selectTestFiles(paths: string[]): string[]
export function listTestFiles(root: string): string[]
export function groupManifest(manifest: string[]): { db: string[]; pure: string[] }
export function reconcile(manifest: string[], executed: string[]): ReconcileResult
export function summarizeReport(report: unknown, root: string): { files: string[]; counts: Counts }
export function formatSummary(manifest: string[], result: ReconcileResult, counts: Counts): string
