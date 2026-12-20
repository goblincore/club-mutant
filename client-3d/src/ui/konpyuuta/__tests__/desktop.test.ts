import { beforeEach, describe, expect, it } from 'vitest'
import { openPortalApp } from '../../../../../packages/konpyuuta/src/lib/portalApps'
import { onlineFriendCount, useMessengerStore } from '../../../../../packages/konpyuuta/src/stores/messengerStore'
import { useWindowStore } from '../../../../../packages/konpyuuta/src/stores/windowStore'

beforeEach(() => {
  useWindowStore.setState({ windows: {}, activeWindowId: null, currentWorkspace: 0, desktopHidden: [] })
  useMessengerStore.getState().resetForUser(null)
  useMessengerStore.getState().resetForUser('me')
})

describe('Opening apps', () => {
  it('reuses an app window, restoring it from minimized or another workspace', () => {
    openPortalApp('mutanttube')
    const id = useWindowStore.getState().activeWindowId!
    useWindowStore.getState().minimizeWindow(id)
    useWindowStore.getState().switchWorkspace(2)
    openPortalApp('mutanttube')
    const state = useWindowStore.getState()
    expect(Object.values(state.windows)).toHaveLength(1)
    expect(state).toMatchObject({ activeWindowId: id, currentWorkspace: 0 })
    expect(state.windows[id].minimized).toBe(false)
  })
  it('lands Messenger on the buddy list without losing a draft', () => {
    useMessengerStore.getState().setActiveConversation('dm:friend')
    useMessengerStore.getState().setDraft('dm:friend', 'unfinished')
    openPortalApp('messenger')
    expect(useMessengerStore.getState().activeConversationId).toBeNull()
    expect(useMessengerStore.getState().drafts['dm:friend']).toBe('unfinished')
  })
  it('keeps background messages unread until explicitly cleared', () => {
    useMessengerStore.getState().receiveMessage({ id: 'live', senderId: 'friend', content: 'hello', createdAt: 10 }, false)
    openPortalApp('messenger')
    expect(useMessengerStore.getState().conversations[0].unread).toBe(1)
  })
})

describe('Window management', () => {
  it('hands focus to the next window when the active one closes or minimizes', () => {
    const store = useWindowStore.getState()
    const a = store.openWindow('help'); const b = store.openWindow('guides'); const c = store.openWindow('mutantbook')
    useWindowStore.getState().minimizeWindow(c)
    expect(useWindowStore.getState().activeWindowId).toBe(b)
    useWindowStore.getState().closeWindow(b)
    expect(useWindowStore.getState().activeWindowId).toBe(a)
  })
  it('shows the desktop and restores the same windows on a second press', () => {
    const store = useWindowStore.getState()
    const a = store.openWindow('help'); const b = store.openWindow('guides')
    useWindowStore.getState().showDesktop()
    expect(Object.values(useWindowStore.getState().windows).every((w) => w.minimized)).toBe(true)
    useWindowStore.getState().showDesktop()
    const state = useWindowStore.getState()
    expect([state.windows[a].minimized, state.windows[b].minimized]).toEqual([false, false])
    expect(state.activeWindowId).toBe(b)
  })
  it('keeps windows per workspace and activates the topmost one on switch', () => {
    const store = useWindowStore.getState()
    const a = store.openWindow('help')
    useWindowStore.getState().switchWorkspace(1)
    expect(useWindowStore.getState().activeWindowId).toBeNull()
    useWindowStore.getState().openWindow('guides')
    useWindowStore.getState().switchWorkspace(0)
    expect(useWindowStore.getState().activeWindowId).toBe(a)
  })
  it('opens windows inside the work area', () => {
    const id = useWindowStore.getState().openWindow('mutanttube', { size: { width: 99999, height: 99999 } })
    const win = useWindowStore.getState().windows[id]
    expect(win.size.width).toBeLessThanOrEqual(1280)
    expect(win.size.height).toBeLessThanOrEqual(800 - 56)
    expect(win.position.y).toBeGreaterThanOrEqual(28)
  })
})

describe('Online friends count', () => {
  it('counts accepted friends, excluding other conversations and removed friends', () => {
    const store = useMessengerStore.getState()
    store.setConnected(true)
    store.setFriendIds(['friend', 'offline'])
    store.mergeConversations(['friend', 'offline', 'stranger'].map((userId) => ({ channelId: `dm:${userId}`, userId, username: userId, displayName: userId, online: userId !== 'offline', unread: 0 })))
    expect(onlineFriendCount(useMessengerStore.getState())).toBe(1)
    store.setPresence(['offline', 'stranger'])
    expect(onlineFriendCount(useMessengerStore.getState())).toBe(1)
    store.setFriendIds([])
    expect(onlineFriendCount(useMessengerStore.getState())).toBe(0)
  })
  it('shows unavailable during disconnect/loading and clears membership on account change', () => {
    const store = useMessengerStore.getState()
    expect(onlineFriendCount(useMessengerStore.getState())).toBeNull()
    store.setConnected(true)
    store.setFriendIds([])
    expect(onlineFriendCount(useMessengerStore.getState())).toBe(0)
    store.setConnected(false)
    expect(onlineFriendCount(useMessengerStore.getState())).toBeNull()
    store.resetForUser('other')
    expect(useMessengerStore.getState().friendIds).toBeNull()
  })
})
