// End-to-end tests: the real UI (Vite) against the real core (trellis-server),
// driving throwaway repositories with system Git. Run: npm run test:e2e
//
// This is browser mode: the same SolidJS UI and the same `trellis_core::rpc`
// as the desktop app; only the transport differs (fetch to /api/rpc instead of
// Tauri invoke). Ports and the config dir are private to the run so a dev
// session and the user's recent-repo list are untouched.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const apiPort = Number(process.env.TRELLIS_E2E_API_PORT) || 4787;
const uiPort = Number(process.env.TRELLIS_E2E_UI_PORT) || 1487;
const configDir = mkdtempSync(join(tmpdir(), "trellis-e2e-config-"));
const env = {
  ...process.env,
  TRELLIS_PORT: String(apiPort),
  TRELLIS_UI_PORT: String(uiPort),
  TRELLIS_CONFIG_DIR: configDir,
} as Record<string, string>;

export default defineConfig({
  testDir: ".",
  // Each test owns its repositories, but the UI shares one API server.
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "../target/e2e-report" }]] : "list",
  outputDir: "../target/e2e-results",
  use: {
    baseURL: `http://127.0.0.1:${uiPort}`,
    viewport: { width: 1600, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 900 } } }],
  webServer: [
    {
      command: "cargo run -q --locked -p trellis-server",
      cwd: "..",
      env,
      url: `http://127.0.0.1:${apiPort}/api/health`,
      timeout: 600_000,
      reuseExistingServer: false,
      stdout: "ignore",
    },
    {
      command: "npx vite",
      cwd: "..",
      env,
      url: `http://127.0.0.1:${uiPort}`,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
