import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../stores/authStore', () => ({ useAuthStore: {
  getState: () => ({ userId: 'me', token: 'token', refreshToken: 'refresh' }),
  subscribe: vi.fn(),
} }))
vi.mock('@heroiclabs/nakama-js', () => ({
  Session: { restore: () => ({ isexpired: () => false, isrefreshexpired: () => false }) },
  Client: class {
    rpc = mock.rpc
    createSocket() { return { connect: vi.fn(), disconnect: vi.fn() } }
  },
}))
import { getUserProfile } from '../nakamaClient'

beforeEach(() => vi.clearAllMocks())

describe('Guestbook profile responses', () => {
  it('uses the requested identity with responses from the older profile RPC', async () => {
    mock.rpc.mockResolvedValue({ payload: { username: 'mika', metadata: {} } })
    expect(await getUserProfile('profile-id')).toEqual({
      user_id: 'profile-id', username: 'mika', display_name: '', avatar_url: '', metadata: {},
    })
    expect(mock.rpc).toHaveBeenCalledWith(expect.anything(), 'get_profile', { user_id: 'profile-id' })
  })

  it('preserves the returned profile identity and metadata', async () => {
    const profile = { user_id: 'profile-id', username: 'mika', display_name: 'Mika', avatar_url: '', metadata: { bio: 'hello' } }
    mock.rpc.mockResolvedValue({ payload: profile })
    expect(await getUserProfile('profile-id')).toEqual(profile)
  })

  it('rejects a missing payload rather than passing it to the app', async () => {
    mock.rpc.mockResolvedValue({})
    await expect(getUserProfile('profile-id')).rejects.toThrow('Profile could not be loaded')
  })
})
