export class RequestTimeoutError extends Error {
  constructor(message = 'The request took too long to complete.') {
    super(message)
    this.name = 'RequestTimeoutError'
  }
}

export async function withRequestTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  message = 'The request took too long to complete.',
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('timeoutMs must be a positive finite number.')
  }

  const controller = new AbortController()
  const externalSignal = options.signal
  let removeExternalAbortListener: () => void = () => {}

  const callerAbortPromise = new Promise<never>((_, reject) => {
    const abort = () => {
      controller.abort()
      reject(new DOMException('The request was cancelled.', 'AbortError'))
    }

    if (externalSignal?.aborted) {
      abort()
      return
    }

    externalSignal?.addEventListener('abort', abort, { once: true })
    removeExternalAbortListener = () => externalSignal?.removeEventListener('abort', abort)
  })

  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const operationPromise = Promise.resolve().then(() => operation(controller.signal))
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort()
      reject(new RequestTimeoutError(message))
    }, timeoutMs)
  })

  try {
    return await Promise.race([operationPromise, timeoutPromise, callerAbortPromise])
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId)
    removeExternalAbortListener()
  }
}
