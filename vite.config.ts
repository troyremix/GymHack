import "./scripts/sites-env.mjs"
import { defineConfig } from "vite"
import vinext from "vinext"
import { cloudflare } from "@cloudflare/vite-plugin"
import { sites } from "./scripts/vite/sites-vite-plugin"

export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
      config: {
        name: "gymhack",
        main: "./worker/index.ts",
        compatibility_date: "2026-05-01",
        compatibility_flags: ["nodejs_compat"],
        assets: { binding: "ASSETS" },
        d1_databases: [
          { binding: "DB", database_name: "local", database_id: "00000000-0000-4000-8000-000000000000" },
        ],
        r2_buckets: [{ binding: "BUCKET", bucket_name: "local" }],
      },
    }),
    sites(),
  ],
  build: { target: "safari16" },
})
