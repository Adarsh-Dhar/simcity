// Global test setup. The Devvit port persists to Redis (in-memory in unit
// tests), so there is no PostgreSQL container to start. Kept as a no-op
// because vitest.config.mjs references this file as `globalSetup`.
export default async function setup(): Promise<void> {}
