import { defineConfig, devices } from "@playwright/test"

const port = process.env.E2E_PORT || "3100"
const baseURL = `http://127.0.0.1:${port}`
// Headless Chromium falls back to SwiftShader (software WebGL, 100-290 ms/frame for the scene), which
// cannot meet the Req 25.10/25.11 frame-time budget. On macOS, ask for the Metal GPU through ANGLE.
const gpuArgs = process.platform === "darwin" ? ["--use-gl=angle", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : []

// Browser tests (Req 24.1, 27.1, 27.2, 27.5). Specs live in e2e/*.spec.ts so Vitest
// (*.test.ts) and the Test_Manifest never see them.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "./test-results/playwright",
  // One shared database: keep workers at 1 locally and in CI. Specs create unique accounts.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never", outputFolder: "test-results/playwright-report" }]] : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        hasTouch: false,
        isMobile: false,
        launchOptions: { args: gpuArgs },
      },
    },
    {
      name: "mobile",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        launchOptions: { args: gpuArgs },
      },
    },
  ],
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 600_000,
    stdout: "pipe",
    stderr: "pipe",
  },
})
