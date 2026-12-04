import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/foundation",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3118", browserName: "chromium" },
  webServer: {
    command: "pnpm --filter @clipx/web exec next start -H 127.0.0.1 -p 3118",
    url: "http://127.0.0.1:3118/dev/components",
    reuseExistingServer: false,
  },
});
