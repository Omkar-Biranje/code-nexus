import assert from 'node:assert/strict'

const productionUrl = (process.env.CODE_NEXUS_PRODUCTION_URL || 'https://code-nexus-hackmind1.vercel.app').replace(/\/$/, '')
const supabaseUrl = (process.env.SUPABASE_URL || 'https://cdxrypnhpbklqxzjncso.supabase.co').replace(/\/$/, '')
const routes = [
  '/',
  '/explore',
  '/compare',
  '/project-guides',
  '/login',
  '/signup',
  '/dashboard',
  '/profile',
  '/notifications',
  '/teams',
  '/skill-gaps',
  '/organizer',
  '/admin',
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
      if (response.ok && response.headers.get('content-type')?.includes('text/html') && body.includes('id="root"')) {
        return body
      }
      lastError = new Error(`Homepage not ready: HTTP ${response.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
  throw lastError ?? new Error('Production homepage did not become ready')
}

const homepage = await waitForHomepage()
console.log(`PASS homepage: ${productionUrl}`)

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
if (assets.length === 0) throw new Error('No versioned JavaScript or CSS assets were referenced by the homepage')

for (const assetUrl of [...new Set(assets)]) {
  const response = await fetchWithTimeout(assetUrl)
  assert.equal(response.status, 200, `Asset failed: ${assetUrl}`)
  console.log(`PASS asset: ${new URL(assetUrl).pathname}`)
}

const webhookUrl = `${supabaseUrl}/functions/v1/whatsapp-webhook?hub.mode=subscribe&hub.verify_token=invalid-smoke-token&hub.challenge=code-nexus-smoke`
const webhook = await fetchWithTimeout(webhookUrl)
assert.equal(webhook.status, 403, 'WhatsApp webhook must reject an invalid verification token')
console.log('PASS WhatsApp webhook rejects invalid verification token')

const linkCode = await fetchWithTimeout(`${supabaseUrl}/functions/v1/whatsapp-link-code`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'link' }),
})
assert.ok([401, 403].includes(linkCode.status), 'Phone-link endpoint must require an authenticated user')
console.log('PASS WhatsApp phone-link endpoint requires authentication')

const dispatcher = await fetchWithTimeout(`${supabaseUrl}/functions/v1/whatsapp-dispatch`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({}),
})
assert.equal(dispatcher.status, 401, 'WhatsApp dispatcher must reject calls without its cron secret')
console.log('PASS WhatsApp dispatcher requires its cron secret')

console.log(`Production smoke checks passed: ${routes.length} routes, ${new Set(assets).size} assets and 3 backend guards.`)
