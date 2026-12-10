/**
 * Client-safe API error types
 */

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public statusText: string,
    public details?: unknown
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** HTTP failures may be plain text or a structured provider error. */
export function getApiErrorMessage(body: string): string {
  try {
    const data = JSON.parse(body)
    if (typeof data?.error === 'string') return data.error
  } catch {
    // Preserve non-JSON upstream responses.
  }
  return body
}

export class NetworkError extends Error {
  constructor(
    message = 'Network error',
    public cause?: unknown
  ) {
    super(message)
    this.name = 'NetworkError'
  }
}
