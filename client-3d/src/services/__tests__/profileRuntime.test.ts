import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const { getProfileRpc } = runInNewContext(readFileSync(new URL('../../../../nakama/modules/index.js', import.meta.url), 'utf8') + '\n({ getProfileRpc });')

describe('Nakama profile RPC', () => {
  it.each([undefined, 'other-user'])('returns the runtime userId for profile lookup %s', (target) => {
    const userId = target ?? 'me'
    // Server runtime User uses userId; the browser SDK User uses id.
    const accountGetId = vi.fn(() => ({ user: { userId, username: 'mika', displayName: 'Mika', metadata: {} } }))
    const result = JSON.parse(getProfileRpc({ userId: 'me' }, {}, { accountGetId }, JSON.stringify(target ? { user_id: target } : {})))
    expect(accountGetId).toHaveBeenCalledWith(userId)
    expect(result).toEqual({ user_id: userId, username: 'mika', display_name: 'Mika', avatar_url: '', metadata: {} })
  })
})
