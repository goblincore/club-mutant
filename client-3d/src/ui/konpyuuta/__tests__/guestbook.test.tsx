import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { KonpyuuTAProvider } from '../../../../../packages/konpyuuta/src/context/KonpyuuTAContext'
import { MutantBook } from '../../../../../packages/konpyuuta/src/components/apps/MutantBook'
import type { SocialService, UserProfile } from '../../../../../packages/konpyuuta/src/types'

let root: ReactTestRenderer | undefined
afterEach(() => { act(() => root?.unmount()); vi.restoreAllMocks() })

describe('Guestbook rendering', () => {
  it.each([undefined, 'profile-id'])('opens a profile with photo seed %s', async (userId) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const service: SocialService = {
      getCurrentUserId: () => 'profile-id',
      getCurrentUsername: () => 'mika',
      getUserProfile: vi.fn().mockResolvedValue({ user_id: userId, username: 'mika', metadata: {} } as UserProfile),
      getMyAccount: vi.fn(),
      getWallPosts: vi.fn().mockResolvedValue({ posts: [] }),
      createWallPost: vi.fn(), deleteWallPost: vi.fn(), listFriends: vi.fn().mockResolvedValue([]),
    }
    await act(async () => {
      root = create(<KonpyuuTAProvider env={{}} socialService={service}><MutantBook /></KonpyuuTAProvider>)
    })
    expect(root!.root.findByProps({ className: 'gb-name' }).children).toEqual(['mika'])
    expect(root!.root.findByProps({ className: 'gb-empty' }).children).toEqual(['No entries yet. Be the first to sign!'])
  })
})
