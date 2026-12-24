import { handleInvite } from "../../cloudflare-worker.js"

export const config = { runtime: "edge" }

export default function invite(request) {
  const url = new URL(request.url)
  url.pathname = url.pathname.replace(/^\/api\//, "/")
  return handleInvite(new Request(url, { method: request.method, headers: request.headers }), {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    WEB_COMPANION_URL: process.env.WEB_COMPANION_URL,
  })
}
