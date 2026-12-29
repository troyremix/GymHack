declare namespace Cloudflare {
  interface Env {
    DB: D1Database
    BUCKET: R2Bucket
    ASSETS: Fetcher
  }
}
interface ImportMeta { env: { DEV: boolean } }
