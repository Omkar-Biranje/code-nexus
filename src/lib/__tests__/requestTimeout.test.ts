import { describe, expect, it, vi } from 'vitest'
import { RequestTimeoutError, withRequestTimeout } from '../requestTimeout'

describe('withRequestTimeout', () => {
  it('returns a result when the operation finishes before the deadline', async () => {
    const result = await withRequestTimeout(async () => 'ready', 100)
    expect(result).toBe('ready')
  })

  it('aborts the operation and rejects when the deadline is exceeded', async () => {
    let signal: AbortSignal | undefined
    const operation = withRequestTimeout(
      nextSignal => {
        signal = nextSignal
        return new Promise<string>(() => undefined)
      },
      10,
      'Explore timed out.',
    )

    await expect(operation).rejects.toMatchObject({
      name: 'RequestTimeoutError',
      message: 'Explore timed out.',
    })
    expect(signal?.aborted).toBe(true)
  })

  it('allows a caller to cancel an in-flight operation', async () => {
    const caller = new AbortController()
    let operationSignal: AbortSignal | undefined
    const operation = withRequestTimeout(
      signal => {
        operationSignal = signal
        return new Promise<string>(() => undefined)
      },
      100,
      'Request timed out.',
      { signal: caller.signal },
    )

    caller.abort()
    await expect(operation).rejects.toMatchObject({ name: 'AbortError' })
    expect(operationSignal?.aborted).toBe(true)
  })

  it('preserves errors thrown by the underlying operation', async () => {
    const failure = new Error('Database request failed.')
    await expect(withRequestTimeout(() => Promise.reject(failure), 100)).rejects.toBe(failure)
  })

  it('rejects invalid timeout values', async () => {
    await expect(withRequestTimeout(async () => 'ready', 0)).rejects.toBeInstanceOf(RangeError)
  })
})
