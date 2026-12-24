// Standard Fetch API entry point, shared with the Vercel edge adapter.
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
const escapeHTML = value => String(value).replace(/[&<>"']/g, ch => entities[ch])

function baseURL(value) {
  const url = new URL(value)
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid deployment URL")
  }
  return value
}

function render({ spanish, title, description, image, redirect, status = 200 }) {
  const lang = spanish ? "es" : "en"
  const label = spanish ? "Abrir invitación" : "Open Invite"
  const heading = escapeHTML(title)
  const text = escapeHTML(description)
  const href = escapeHTML(redirect)
  const html = `<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${heading}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Doorhook">
<meta property="og:title" content="${heading}">
<meta property="og:description" content="${text}">
${image ? `<meta property="og:image" content="${escapeHTML(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">` : ""}
<meta name="twitter:card" content="summary_large_image">
${redirect ? `<meta http-equiv="refresh" content="0;url=${href}">` : ""}
<style>
body{background:#fff8ef;color:#302936;font:1.1rem/1.5 system-ui;margin:12vh auto;padding:1.5rem;max-width:32rem;overflow-wrap:anywhere}
strong{color:#70436d}h1{font-size:1.7rem;line-height:1.25}a{display:inline-block;padding:.8rem 1.4rem;background:#52314f;color:white;text-decoration:none;border-radius:2rem}
</style></head><body><strong>Doorhook</strong><h1>${heading}</h1><p>${text}</p>
${redirect ? `<a id="invite" href="${href}">${label}</a>
<script>location.replace(document.getElementById("invite").href)</script>` : ""}
</body></html>`
  return new Response(html, { status, headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=60",
    "Referrer-Policy": "no-referrer",
    "Vary": "Accept-Language",
  } })
}

export async function handleInvite(request, env, fetcher = fetch) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } })
  const url = new URL(request.url)
  const lang = url.searchParams.get("lang")
  const spanish = lang === "es" || (lang !== "en" && /^es/i.test(request.headers.get("Accept-Language") || ""))
  const token = /^\/g\/([A-Za-z0-9_-]{8,128})$/.exec(url.pathname)?.[1]
  let image
  const neutral = () => render({
    spanish, image, status: token ? 200 : 404,
    title: spanish ? "💌 Planes e invitaciones familiares" : "💌 Family plans & invites",
    description: spanish ? "Pide un enlace nuevo a tu anfitrión." : "Ask your host for a new invitation link.",
  })

  try {
    const web = baseURL(env.WEB_COMPANION_URL)
    image = web.replace(/\/+$/, "") + "/og-card.png"
    const project = baseURL(env.SUPABASE_URL).replace(/\/+$/, "")
    const key = env.SUPABASE_ANON_KEY
    if (!token || !key || key.startsWith("sb_secret_")) return neutral()
    const response = await fetcher(project + "/rest/v1/rpc/hubbub_fetch_gathering_invite", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_invite_token: token }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return neutral()
    const invite = await response.json()
    const event = invite?.event
    if (!event?.title || !event.startDate) return neutral()
    const date = new Intl.DateTimeFormat(spanish ? "es" : "en", {
      timeZone: invite.timeZoneID || "UTC", weekday: "short", month: "short", day: "numeric",
      ...(!event.isAllDay && { hour: "numeric", minute: "2-digit" }),
    }).format(new Date(event.startDate))
    const count = (event.aggregateHeadcount ?? event.headcount)?.goingPeople
    const description = [
      event.location,
      invite.familyName && (spanish ? "Organiza " : "Hosted by ") + invite.familyName,
      count > 0 && (spanish ? count + " asistirán" : count + " going"),
      event.inviteMessage,
      spanish ? "Toca para confirmar — sin instalar la app" : "Tap to RSVP — no app needed",
    ].filter(Boolean).join(" · ")
    const redirect = web + "#gathering=" + encodeURIComponent(token) + "&url=" + encodeURIComponent(project)
      + "&key=" + encodeURIComponent(key) + (spanish ? "&lang=es" : "")
    return render({ spanish, image, redirect, description, title: (event.sticker || "💌") + " " + event.title + " · " + date })
  } catch {
    return neutral()
  }
}

export default {
  fetch(request, env) { return handleInvite(request, env) },
}
