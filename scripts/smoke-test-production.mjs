import assert from 'node:assert/strict'

const productionUrl = (process.env.CODE_NEXUS_PRODUCTION_URL || 'https://code-nexus-hackmind1.vercel.app').replace(/\/$/, '')
const supabaseUrl = (process.env.SUPABASE_URL || 'https://cdxrypnhpbklqxzjncso.supabase.co').replace(/\/$/, '')

const routes = [
  '/',
  '/explore',
  '/hackathons/code-nexus-smoke-event',
  '/compare',
  '/project-guides',
  '/login',
  '/signup',
  '/dashboard',
  '/profile',
  '/notifications',
  '/teams',
  '/skill-gaps',
  '/tasks',
  '/workspace/code-nexus-smoke-team',
  '/organizer',
  '/my-registrations',
  '/hackathons/code-nexus-smoke-event/register',
  '/admin',
  '/does-not-exist',
]

async function fetchWithTimeout(url, options = {}) {
  return fetch(url, {
    ...options,
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  })
}

async function waitForHomepage() {
  let lastError
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      const response = await fetchWithTimeout(productionUrl)
      const body = await response.text()
      if (
        response.ok &&
        response.headers.get('content-type')?.includes('text/html') &&
        body.includes('id="root"')
      ) {
        return { response, body }
      }
      lastError = new Error(`Homepage not ready: HTTP ${response.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
  throw lastError ?? new Error('Production homepage did not become ready')
}

assert.equal(new URL(productionUrl).protocol, 'https:', 'Production URL must use HTTPS')

const { response: homepageResponse, body: homepage } = await waitForHomepage()
const hsts = homepageResponse.headers.get('strict-transport-security') ?? ''
const hstsMaxAge = Number(hsts.match(/max-age=(\d+)/i)?.[1] ?? 0)
assert.ok(hstsMaxAge >= 31_536_000, 'Production must send HSTS with at least one year of max-age')
console.log(`PASS homepage, HTTPS and HSTS: ${productionUrl}`)

for (const route of routes.slice(1)) {
  const response = await fetchWithTimeout(`${productionUrl}${route}`)
  const body = await response.text()
  assert.equal(response.status, 200, `${route} should be served by the SPA fallback`)
  assert.match(response.headers.get('content-type') || '', /text\/html/i, `${route} should return HTML`)
  assert.ok(body.includes('id="root"'), `${route} should include the application root`)
  console.log(`PASS route: ${route}`)
}

const assets = [...homepage.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)]
  .map((match) => new URL(match[1], productionUrl).toString())
const uniqueAssets = [...new Set(assets)]
assert.ok(uniqueAssets.length >= 2, 'Homepage should reference versioned JavaScript and CSS assets')

for (const assetUrl of uniqueAssets) {
  const response = await fetchWithTimeout(assetUrl)
  assert.equal(response.status, 200, `Asset failed: ${assetUrl}`)
  const contentType = response.headers.get('content-type') || ''
  const pathname = new URL(assetUrl).pathname
  if (pathname.endsWith('.js')) assert.match(contentType, /javascript|ecmascript/i, `Invalid JS content type: ${assetUrl}`)
  if (pathname.endsWith('.css')) assert.match(contentType, /text\/css/i, `Invalid CSS content type: ${assetUrl}`)
  console.log(`PASS asset: ${pathname}`)
}

const webhookUrl = new URL(`${supabaseUrl}/functions/v1/whatsapp-webhook`)
webhookUrl.searchParams.set('hub.mode', 'subscribe')
webhookUrl.searchParams.set('hub.verify_token', 'invalid-code-nexus-production-smoke-token')
webhookUrl.searchParams.set('hub.challenge', 'code-nexus-smoke')
const webhook = await fetchWithTimeout(webhookUrl)
assert.equal(webhook.status, 403, 'WhatsApp webhook must reject an invalid verification token')
console.log('PASS WhatsApp webhook rejects an invalid verification token')

const linkCode = await fetchWithTimeout(`${supabaseUrl}/functions/v1/whatsapp-link-code`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'link' }),
})
assert.equal(linkCode.status, 401, 'Phone-link endpoint must require an authenticated user')
console.log('PASS WhatsApp phone-link endpoint requires authentication')

const dispatcher = await fetchWithTimeout(`${supabaseUrl}/functions/v1/whatsapp-dispatch`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({}),
})
assert.equal(dispatcher.status, 401, 'WhatsApp dispatcher must reject calls without its cron secret')
console.log('PASS WhatsApp dispatcher requires its cron secret')

console.log(
  `Production smoke checks passed: ${routes.length} routes, ${uniqueAssets.length} assets, HTTPS/HSTS and 3 backend guards.`,
)
