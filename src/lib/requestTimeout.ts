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
  const abortFromCaller = () => controller.abort()
  if (externalSignal?.aborted) {
    controller.abort()
  } else {
    externalSignal?.addEventListener('abort', abortFromCaller, { once: true })
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const operationPromise = Promise.resolve().then(() => operation(controller.signal))
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort()
      reject(new RequestTimeoutError(message))
    }, timeoutMs)
  })

  try {
    return await Promise.race([operationPromise, timeoutPromise])
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', abortFromCaller)
  }
}
