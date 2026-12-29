import { env } from "cloudflare:workers"
import { api } from "../../../worker/api"
export const dynamic = "force-dynamic"
const handle = (request: Request) => api(request, env, import.meta.env.DEV)
export { handle as GET, handle as POST, handle as PUT, handle as DELETE }
