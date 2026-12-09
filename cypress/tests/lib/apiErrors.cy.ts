import { getApiErrorMessage } from '@/lib/apiErrors'

describe('provider HTTP error messages', () => {
  it('shows the actionable setup and quota message rather than serialized JSON', () => {
    expect(getApiErrorMessage(JSON.stringify({ error: 'Set AUDIOBOOKDB_API_KEY on the server.', code: 'audiobookdb_key_required' }))).to.equal(
      'Set AUDIOBOOKDB_API_KEY on the server.'
    )
    expect(getApiErrorMessage(JSON.stringify({ error: 'Try again in 12 seconds.', code: 'audiobookdb_rate_limited', retryAfter: 12 }))).to.equal(
      'Try again in 12 seconds.'
    )
  })

  it('retains plain-text failures from other endpoints', () => {
    expect(getApiErrorMessage('Forbidden')).to.equal('Forbidden')
    expect(getApiErrorMessage('')).to.equal('')
  })

  it('does not stringify an object-valued error into an object display', () => {
    const body = JSON.stringify({ error: { message: 'Bad gateway' } })
    expect(getApiErrorMessage(body)).to.equal(body)
    expect(getApiErrorMessage('null')).to.equal('null')
  })
})
