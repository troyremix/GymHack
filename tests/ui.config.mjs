import { defineConfig, devices } from "@playwright/test"
export default defineConfig({
  testDir: ".",
  testMatch: "journal.spec.mjs",
  outputDir: "../test-results",
  timeout: 75_000,
  expect: { timeout: 10_000 },
  workers: 2,
  reporter: "line",
  use: {
    actionTimeout: 10_000,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "iphone", use: { ...devices["iPhone 13"], browserName: "webkit", deviceScaleFactor: 1 } },
    {
      name: "compact",
      use: {
        ...devices["iPhone SE"],
        browserName: "webkit",
        deviceScaleFactor: 1,
        viewport: { width: 320, height: 640 },
      },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], browserName: "chromium", viewport: { width: 1440, height: 950 } },
    },
  ],
})
