import { resolve } from "node:path"
import { cp } from "node:fs/promises"
import type { Plugin } from "vite"

// Keep the production manifest and the immutable D1 migrations in the artifact.
export function sites(): Plugin {
  return {
    name: "gymhack-sites-manifest",
    apply: "build",
    async writeBundle() {
      if (this.environment.name !== "rsc") return
      const root = process.cwd()
      const out = resolve(root, "dist")
      await cp(resolve(root, ".openai/hosting.json"), resolve(out, ".openai/hosting.json"))
      await cp(resolve(root, "drizzle"), resolve(out, "drizzle"), { recursive: true })
    },
  }
}
