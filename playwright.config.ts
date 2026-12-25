import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: {baseURL:'http://127.0.0.1:3100',channel:'chrome'},
  webServer: {
    command:'npm run start -- --hostname 127.0.0.1 --port 3100',
    url:'http://127.0.0.1:3100',
    timeout:60_000,
  },
})
