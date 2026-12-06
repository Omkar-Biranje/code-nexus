import { strict as assert } from 'node:assert'
import {
  authorizeAdminOrCron,
  corsHeaders,
  isOriginAllowed,
  parseOriginAllowlist,
  readJsonRequest,
  validateEmptyJsonRequest,
} from '../_shared/http.ts'

Deno.test('CORS accepts only exact HTTPS or loopback origins', () => {
  const allowed = parseOriginAllowlist('https://app.example.invalid,http://127.0.0.1:3000,https://app.example.invalid/path,*')
  assert.deepEqual(allowed, ['https://app.example.invalid', 'http://127.0.0.1:3000'])
  assert.equal(isOriginAllowed(new Request('http://local.test'), allowed), true)
  assert.equal(
    isOriginAllowed(new Request('http://local.test', { headers: { origin: 'https://app.example.invalid' } }), allowed),
    true,
  )
  assert.equal(
    isOriginAllowed(new Request('http://local.test', { headers: { origin: 'https://untrusted.invalid' } }), allowed),
    false,
  )
  assert.equal(
    corsHeaders(new Request('http://local.test', { headers: { origin: 'https://untrusted.invalid' } }), allowed)
      .get('access-control-allow-origin'),
    null,
  )
})

Deno.test('JSON request parsing rejects unsupported, malformed, and oversized bodies', async () => {
  const valid = new Request('http://local.test', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: '{"sourceId":"fixture"}',
  })
  assert.deepEqual(await readJsonRequest(valid), { sourceId: 'fixture' })

  const wrongType = new Request('http://local.test', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{}',
  })
  await assert.rejects(readJsonRequest(wrongType), /invalid_content_type/)

  const malformed = new Request('http://local.test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"broken":',
  })
  await assert.rejects(readJsonRequest(malformed), /invalid_json/)

  const oversized = new Request('http://local.test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: 'x'.repeat(9_000),
  })
  await assert.rejects(readJsonRequest(oversized), /request_too_large/)
})

Deno.test('empty JSON requests accept only an empty object or absent body', async () => {
  await validateEmptyJsonRequest(new Request('http://local.test', { method: 'POST' }))
  await validateEmptyJsonRequest(new Request('http://local.test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))
  await assert.rejects(
    validateEmptyJsonRequest(new Request('http://local.test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"unexpected":true}',
    })),
    /unexpected_request_body/,
  )
})

Deno.test('cron and admin authorization fail closed and use the admin RPC result', async () => {
  const originalFetch = globalThis.fetch
  const userId = 'c5c50000-0000-4000-8000-000000000001'
  let adminResult: boolean | 'error' = true
  let authStatus = 200
  const requestedPaths: string[] = []

  globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init)
    const url = new URL(request.url)
    requestedPaths.push(url.pathname)

    if (url.pathname === '/auth/v1/user') {
      if (authStatus !== 200) return new Response('{"message":"invalid token"}', { status: authStatus })
      return Response.json({ id: userId, aud: 'authenticated', role: 'authenticated' })
    }
    if (url.pathname === '/rest/v1/rpc/is_admin') {
      if (adminResult === 'error') {
        return Response.json({ code: 'XX000', message: 'mock RPC error' }, { status: 500 })
      }
      return Response.json(adminResult)
    }
    throw new Error(`unexpected mocked request path: ${url.pathname}`)
  }

  const context = {
    supabaseUrl: 'http://127.0.0.1:54321',
    anonKey: 'mock-local-anon-key',
    cronSecret: 'mock-local-cron-secret',
  }

  try {
    assert.equal(
      await authorizeAdminOrCron(
        new Request('http://local.test', { headers: { 'x-cron-secret': 'mock-local-cron-secret' } }),
        context,
      ),
      'cron',
    )
    assert.equal(await authorizeAdminOrCron(new Request('http://local.test'), context), null)
    assert.equal(
      await authorizeAdminOrCron(
        new Request('http://local.test', { headers: { 'x-cron-secret': 'wrong-test-secret' } }),
        context,
      ),
      null,
    )

    const adminRequest = () => new Request('http://local.test', {
      headers: { authorization: 'Bearer mocked-disposable-user-token' },
    })
    assert.equal(await authorizeAdminOrCron(adminRequest(), context), 'admin')
    adminResult = false
    assert.equal(await authorizeAdminOrCron(adminRequest(), context), 'forbidden')
    adminResult = 'error'
    assert.equal(await authorizeAdminOrCron(adminRequest(), context), null)
    adminResult = true
    authStatus = 401
    assert.equal(await authorizeAdminOrCron(adminRequest(), context), null)

    assert.ok(requestedPaths.includes('/auth/v1/user'))
    assert.ok(requestedPaths.includes('/rest/v1/rpc/is_admin'))
  } finally {
    globalThis.fetch = originalFetch
  }
})
