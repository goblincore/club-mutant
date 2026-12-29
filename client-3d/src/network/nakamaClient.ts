import { Client, Session } from '@heroiclabs/nakama-js'
import type { Socket, Presence, ChannelMessage } from '@heroiclabs/nakama-js'
import { useAuthStore } from '../stores/authStore'
import { usePresenceStore } from '../stores/presenceStore'

const NAKAMA_SERVER_KEY = import.meta.env.VITE_NAKAMA_SERVER_KEY || 'clubmutant_dev'
const NAKAMA_HOST = import.meta.env.VITE_NAKAMA_HOST || 'localhost'
const NAKAMA_PORT = import.meta.env.VITE_NAKAMA_PORT || '7350'
const NAKAMA_USE_SSL = import.meta.env.VITE_NAKAMA_USE_SSL === 'true'

let _client: Client | null = null
let _session: Session | null = null
let _socket: Socket | null = null
let _socketConnect: Promise<void> | null = null
let _socketEpoch = 0
let _reconnectTimer: ReturnType<typeof setTimeout> | null = null
let _reconnectAttempts = 0
const RECONNECT_DELAY_MS = 3000
const MAX_RECONNECT_ATTEMPTS = 10

// ── Notification listener registry ─────────────────────────────────────────
type NotificationListener = (notification: { code: number; content: unknown; sender_id: string }) => void
const _notificationListeners: NotificationListener[] = []

/**
 * Register a notification listener. Returns an unsubscribe function.
 * Listeners are called for ALL notifications — filter by code in your callback.
 */
export function onNotification(listener: NotificationListener): () => void {
  _notificationListeners.push(listener)
  return () => {
    const idx = _notificationListeners.indexOf(listener)
    if (idx >= 0) _notificationListeners.splice(idx, 1)
  }
}

// Registries survive socket replacement; consumers never own socket callbacks.
const channelListeners = new Set<(message: ChannelMessage) => void>()
const socketListeners = new Set<(socket: Socket | null) => void>()
export function onChannelMessage(listener: (message: ChannelMessage) => void): () => void {
  channelListeners.add(listener)
  return () => { channelListeners.delete(listener) }
}
export function onSocketChange(listener: (socket: Socket | null) => void): () => void {
  socketListeners.add(listener)
  listener(_socket)
  return () => { socketListeners.delete(listener) }
}
function notifySocketChange() {
  for (const listener of socketListeners) {
    try { listener(_socket) } catch (err) { console.warn('[nakama] Socket listener error:', err) }
  }
}

// Default DM notification logger
onNotification((notification) => {
  if (notification.code === 100) {
    const data = notification.content as {
      messageId: string
      senderId: string
      senderUsername: string
      subject: string
      preview: string
    }
    console.log('[nakama] DM notification from %s', data.senderUsername)
  }
})

function getClient(): Client {
  if (!_client) {
    _client = new Client(NAKAMA_SERVER_KEY, NAKAMA_HOST, NAKAMA_PORT, NAKAMA_USE_SSL)
  }
  return _client
}

/**
 * Restore a Nakama session from stored tokens.
 * Automatically refreshes if the access token is expired but refresh token is valid.
 * Does NOT call logout() on network failure — the user stays authenticated and the
 * token will be retried on the next API call.
 */
export async function restoreNakamaSession(): Promise<Session | null> {
  const store = useAuthStore.getState()
  if (!store.token || !store.refreshToken) return null

  try {
    _session = Session.restore(store.token, store.refreshToken)
  } catch (err) {
    console.warn('[nakama] Failed to parse stored session tokens:', err)
    _session = null
    return null
  }

  const now = Date.now() / 1000
  const expired = _session.isexpired(now)
  const refreshExpired = _session.isrefreshexpired(now)
  console.log('[nakama] restoreNakamaSession: isexpired=%s isrefreshexpired=%s', expired, refreshExpired)

  if (expired) {
    if (refreshExpired) {
      console.warn('[nakama] Both tokens expired — logging out')
      store.logout()
      return null
    }

    try {
      const client = getClient()
      _session = await client.sessionRefresh(_session)

      store.setAuth(
        _session.token,
        _session.refresh_token,
        _session.username ?? store.username ?? '',
        _session.user_id ?? store.userId ?? '',
      )
    } catch (err) {
      // Network failure or server rejection — clear SDK session but keep store auth.
      // The user remains authenticated; getValidToken() will retry on next room join.
      console.warn('[nakama] Session refresh failed (keeping auth state):', err)
      _session = null
      return null
    }
  }

  if (_session) {
    connectSocket().catch((err) =>
      console.warn('[nakama] Socket connect failed on restore:', err),
    )
  }

  return _session
}

/**
 * Authenticate with email + password. Creates account if `create` is true.
 */
export async function authenticateEmail(
  email: string,
  password: string,
  create: boolean,
  username?: string,
): Promise<Session> {
  const client = getClient()
  const authenticated = await client.authenticateEmail(email, password, create, username)

  useAuthStore.getState().setAuth(
    authenticated.token,
    authenticated.refresh_token,
    authenticated.username ?? username ?? '',
    authenticated.user_id ?? '',
  )

  _session = authenticated

  connectSocket().catch((err) =>
    console.warn('[nakama] Socket connect failed after auth:', err),
  )

  return _session
}

/**
 * Get current valid token string for passing to Colyseus.
 * Returns null if not authenticated. Auto-refreshes expired tokens, and with
 * `minValiditySec` also refreshes a still-valid token that expires sooner than that.
 */
export async function getValidToken(minValiditySec = 0): Promise<string | null> {
  if (!_session) {
    const restored = await restoreNakamaSession()
    if (!restored) return null
    _session = restored
  }

  const now = Date.now() / 1000
  if (_session.isexpired(now + minValiditySec)) {
    if (_session.isrefreshexpired(now)) {
      // Only a hard failure if the token itself is dead; a still-valid token is returned as is.
      if (!_session.isexpired(now)) return _session.token
      console.warn('[nakama] getValidToken: both tokens expired — logging out')
      useAuthStore.getState().logout()
      return null
    }

    try {
      const client = getClient()
      _session = await client.sessionRefresh(_session)
      useAuthStore.getState().setAuth(
        _session.token,
        _session.refresh_token,
        _session.username ?? '',
        _session.user_id ?? '',
      )
    } catch {
      // Network failure or transient server error — don't logout.
      // Return null so the caller joins as guest; they remain authenticated
      // in the store and the token will be retried on the next room join.
      _session = null
      return null
    }
  }

  return _session.token
}

export function getCurrentSession(): Session | null {
  return _session
}

export function clearNakamaSession(): void {
  disconnectSocket()
  _session = null
}

// ── Socket / Presence ───────────────────────────────────────────────────────

function scheduleReconnect(): void {
  if (_reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    console.warn('[nakama] Max reconnect attempts reached, giving up')
    return
  }
  const delay = Math.min(RECONNECT_DELAY_MS * Math.pow(2, _reconnectAttempts), 30_000)
  _reconnectTimer = setTimeout(async () => {
    _reconnectAttempts++
    _socket = null
    try {
      await connectSocket()
    } catch {
      scheduleReconnect()
    }
  }, delay)
}

/**
 * Open a Nakama WebSocket for presence tracking.
 * createStatus=true makes this user appear online to friends.
 */
export async function connectSocket(): Promise<void> {
  if (_socket) return
  if (_socketConnect) return _socketConnect
  const epoch = _socketEpoch
  const attempt = Promise.resolve().then(async () => {
    const session = await ensureSession()
    if (epoch !== _socketEpoch) return
    const socket = getClient().createSocket(NAKAMA_USE_SSL)

    socket.ondisconnect = () => {
      if (socket !== _socket) return
      console.warn('[nakama] Socket disconnected')
      _socket = null
      usePresenceStore.getState().clear()
      notifySocketChange()
      scheduleReconnect()
    }

    socket.onstatuspresence = (event) => {
      if (epoch !== _socketEpoch || (_socket && socket !== _socket)) return
      const store = usePresenceStore.getState()
      if (event.joins?.length) {
        const ids = event.joins.map((p: Presence) => p.user_id)
        store.addOnline(ids)
      }
      if (event.leaves?.length) {
        const ids = event.leaves.map((p: Presence) => p.user_id)
        store.removeOnline(ids)
      }
    }

    socket.onnotification = (notification) => {
      if (epoch !== _socketEpoch || (_socket && socket !== _socket)) return
      for (const listener of _notificationListeners) {
        try {
          listener(notification as { code: number; content: unknown; sender_id: string })
        } catch (err) {
          console.warn('[nakama] Notification listener error:', err)
        }
      }
    }

    socket.onchannelmessage = (message) => {
      if (epoch !== _socketEpoch || (_socket && socket !== _socket)) return
      for (const listener of channelListeners) {
        try { listener(message) } catch (err) { console.warn('[nakama] Channel listener error:', err) }
      }
    }
    await socket.connect(session, true)
    if (epoch !== _socketEpoch) {
      socket.ondisconnect = () => {}
      socket.disconnect(false)
      return
    }
    _socket = socket
    notifySocketChange()
    _reconnectAttempts = 0
    if (_reconnectTimer) {
      clearTimeout(_reconnectTimer)
      _reconnectTimer = null
    }
    console.log('[nakama] Socket connected, presence active')
  }).finally(() => { if (_socketConnect === attempt) _socketConnect = null })
  _socketConnect = attempt
  return attempt
}

export function disconnectSocket(): void {
  _socketEpoch++
  _socketConnect = null
  if (_reconnectTimer) {
    clearTimeout(_reconnectTimer)
    _reconnectTimer = null
  }
  if (_socket) {
    _socket.ondisconnect = () => {} // prevent reconnect on intentional disconnect
    _socket.disconnect(false)
    _socket = null
  }
  usePresenceStore.getState().clear()
  notifySocketChange()
}

/**
 * Get the current Nakama socket for direct channel operations.
 * Returns null if not connected.
 */
export function getSocket(): Socket | null {
  return _socket
}

/**
 * Follow friends for real-time status updates.
 * Returns their current online presences to seed initial state.
 */
export async function followFriends(userIds: string[]): Promise<void> {
  if (!_socket || !userIds.length) return
  try {
    const status = await _socket.followUsers(userIds)
    if (status.presences?.length) {
      usePresenceStore.getState().addOnline(
        status.presences.map((p: Presence) => p.user_id),
      )
    }
  } catch (err) {
    console.warn('[nakama] followFriends failed:', err)
  }
}

useAuthStore.subscribe((state, previous) => {
  if (state.userId !== previous.userId) {
    disconnectSocket()
    _session = null
  }
})

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Returns a valid session, restoring from stored tokens if needed.
 * Unlike requireSession() (sync, throws if null), this lazily restores the session
 * so social API calls work in the lobby before any room join has occurred.
 */
async function ensureSession(): Promise<Session> {
  if (!_session) {
    await restoreNakamaSession()
  }
  if (!_session) throw new Error('Not authenticated')
  return _session
}

// ── Friends API ──────────────────────────────────────────────────────────────

/**
 * Send a friend request by Nakama user ID and/or username.
 * Also used to accept an incoming request (mutual confirmation).
 */
export async function sendFriendRequest(userIds: string[], usernames: string[]): Promise<void> {
  await getClient().addFriends(await ensureSession(), userIds, usernames)
}

export async function removeFriend(userId: string): Promise<void> {
  await getClient().deleteFriends(await ensureSession(), [userId])
}

/**
 * List friends by state:
 *   0 = mutual friends, 1 = sent invites (awaiting), 2 = received invites, 3 = blocked
 * Omit state to get all.
 */
export async function listFriends(state?: number): Promise<import('@heroiclabs/nakama-js').Friend[]> {
  const result = await getClient().listFriends(await ensureSession(), state, 100)
  return result.friends ?? []
}

// ── Users API ────────────────────────────────────────────────────────────────

export async function getNakamaUsers(
  usernames: string[],
): Promise<import('@heroiclabs/nakama-js').User[]> {
  const result = await getClient().getUsers(await ensureSession(), undefined, usernames)
  return result.users ?? []
}

// ── Notifications API ────────────────────────────────────────────────────────

export async function listNotifications(
  limit = 20,
): Promise<import('@heroiclabs/nakama-js').Notification[]> {
  const result = await getClient().listNotifications(await ensureSession(), limit)
  return result.notifications ?? []
}

export async function deleteNotifications(ids: string[]): Promise<void> {
  await getClient().deleteNotifications(await ensureSession(), ids)
}

// ── Profile / Account API ───────────────────────────────────────────────────

export interface ProfileMetadata {
  bio?: string
  favorite_song?: string
  links?: Array<{ label: string; url: string }>
  background_url?: string
}

/**
 * Update profile metadata via server-side RPC. Merges with existing metadata.
 */
export async function updateProfileMetadata(metadata: ProfileMetadata): Promise<ProfileMetadata> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'update_profile', metadata)
  return (result.payload as { success: boolean; metadata: ProfileMetadata }).metadata
}

/**
 * Update client-writable account fields (avatar_url, display_name).
 */
export async function updateAccountFields(fields: {
  avatar_url?: string
  display_name?: string
}): Promise<void> {
  const session = await ensureSession()
  await getClient().updateAccount(session, fields)
}

/**
 * Get full account info for the current user.
 */
export async function getMyAccount() {
  const session = await ensureSession()
  return getClient().getAccount(session)
}

// ── Playlist API ────────────────────────────────────────────────────────────

import type { MyPlaylist, PlaylistTrack } from '../stores/playlistStore'

interface ServerPlaylist {
  id: string
  name: string
  items: PlaylistTrack[]
  createdAt: number
  updatedAt: number
}

export interface ServerPlaylistMeta {
  id: string
  name: string
  trackCount: number
  createdAt: number
  updatedAt: number
}

/**
 * Fetch all playlists from Nakama, paginating through all pages.
 */
export async function listServerPlaylists(): Promise<ServerPlaylist[]> {
  const session = await ensureSession()
  const all: ServerPlaylist[] = []
  let cursor: string | null = null

  do {
    const result = await getClient().rpc(session, 'list_playlists', cursor ? { cursor } : {})
    const data = result.payload as { playlists: ServerPlaylist[]; cursor: string | null }
    if (data.playlists) {
      for (const p of data.playlists) all.push(p)
    }
    cursor = data.cursor || null
  } while (cursor)

  return all
}

/**
 * Fetch playlist metadata only (no items) — lightweight startup listing for
 * lazy item loading. Requires the get_playlist/include_items Nakama module.
 */
export async function listServerPlaylistsMeta(): Promise<ServerPlaylistMeta[]> {
  const session = await ensureSession()
  const all: ServerPlaylistMeta[] = []
  let cursor: string | null = null

  do {
    const params: Record<string, unknown> = { include_items: false }
    if (cursor) params.cursor = cursor
    const result = await getClient().rpc(session, 'list_playlists', params)
    const data = result.payload as { playlists: ServerPlaylistMeta[]; cursor: string | null }
    if (data.playlists) {
      for (const p of data.playlists) all.push(p)
    }
    cursor = data.cursor || null
  } while (cursor)

  return all
}

/**
 * Fetch one playlist with its full items list.
 */
export async function getServerPlaylist(id: string): Promise<ServerPlaylist> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'get_playlist', { id })
  const data = result.payload as { playlist: ServerPlaylist }
  return data.playlist
}

/**
 * Save (create or update) a playlist on the server.
 */
export async function saveServerPlaylist(playlist: {
  id: string
  name: string
  items: PlaylistTrack[]
}): Promise<void> {
  const session = await ensureSession()
  await getClient().rpc(session, 'save_playlist', playlist)
}

/**
 * Delete a playlist from the server.
 */
export async function deleteServerPlaylist(id: string): Promise<void> {
  const session = await ensureSession()
  await getClient().rpc(session, 'delete_playlist', { id })
}

// ── User Profile Lookup ─────────────────────────────────────────────────────

export interface UserProfileData {
  user_id: string
  username: string
  display_name: string
  avatar_url: string
  metadata: Record<string, unknown>
}

/**
 * Get another user's profile via server-side RPC.
 */
export async function getUserProfile(userId: string): Promise<UserProfileData> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'get_profile', { user_id: userId })
  const profile = result.payload as Partial<UserProfileData> | undefined
  if (!profile || typeof profile !== 'object') {
    throw new Error('Profile could not be loaded. Please try again.')
  }
  return {
    // Older runtimes omitted this field by reading the browser SDK's `id`
    // instead of the server runtime's `userId`. Keep those responses usable.
    user_id: profile.user_id || userId,
    username: profile.username ?? '',
    display_name: profile.display_name ?? '',
    avatar_url: profile.avatar_url ?? '',
    metadata: profile.metadata ?? {},
  }
}

// ── Direct Messaging API ────────────────────────────────────────────────────

import type { MailMessage, ConversationSummary } from '../../../types/Mail'

export async function sendDirectMessage(
  recipientId: string,
  subject: string,
  body: string,
): Promise<{ messageId: string; createdAt: number }> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'send_message', {
    recipient_id: recipientId,
    subject,
    body,
  })
  return result.payload as { messageId: string; createdAt: number }
}

export async function listConversations(
  cursor?: string,
): Promise<{ conversations: ConversationSummary[]; cursor?: string }> {
  const session = await ensureSession()
  const result = await getClient().rpc(
    session,
    'list_conversations',
    cursor ? { cursor } : {},
  )
  return result.payload as { conversations: ConversationSummary[]; cursor?: string }
}

export async function getDirectMessages(
  otherUserId: string,
  cursor?: string,
): Promise<{ messages: MailMessage[]; cursor?: string }> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'get_messages', {
    other_user_id: otherUserId,
    cursor,
  })
  return result.payload as { messages: MailMessage[]; cursor?: string }
}

export async function markMessagesRead(otherUserId: string): Promise<void> {
  const session = await ensureSession()
  await getClient().rpc(session, 'mark_read', { other_user_id: otherUserId })
}

// Postbox shares authentication and the socket, while keeping letters separate from DMs.
export async function postboxRpc<T>(name: 'send_letter' | 'list_letters' | 'update_letter', payload: object): Promise<T> {
  const result = await getClient().rpc(await ensureSession(), name, payload)
  return result.payload as T
}

// ── Wall Posts ────────────────────────────────────────────────────────

export interface WallPost {
  postId: string
  authorId: string
  authorUsername: string
  targetUserId: string
  content: string
  createdAt: number
}

export async function createWallPost(
  targetUserId: string,
  content: string,
): Promise<WallPost> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'create_wall_post', {
    target_user_id: targetUserId,
    content,
  })
  const payload = result.payload as { postId: string; createdAt: number }
  return {
    postId: payload.postId,
    authorId: session.user_id || '',
    authorUsername: session.username || '',
    targetUserId,
    content,
    createdAt: payload.createdAt,
  }
}

export async function getWallPosts(
  targetUserId: string,
  cursor?: string,
): Promise<{ posts: WallPost[]; cursor?: string }> {
  const session = await ensureSession()
  const result = await getClient().rpc(session, 'get_wall_posts', {
    target_user_id: targetUserId,
    cursor,
  })
  return result.payload as { posts: WallPost[]; cursor?: string }
}

export async function deleteWallPost(
  postId: string,
  targetUserId: string,
): Promise<void> {
  const session = await ensureSession()
  await getClient().rpc(session, 'delete_wall_post', {
    post_id: postId,
    target_user_id: targetUserId,
  })
}

// ── User Settings (Nakama storage) ──────────────────────────────────────────

export async function getUserSetting<T = unknown>(key: string): Promise<T | null> {
  const session = await ensureSession()
  const result = await getClient().readStorageObjects(session, {
    object_ids: [{ collection: 'user_settings', key, user_id: session.user_id! }],
  })
  const obj = result.objects?.[0]
  return obj ? (obj.value as T) : null
}

export async function setUserSetting(key: string, value: unknown): Promise<void> {
  const session = await ensureSession()
  await getClient().writeStorageObjects(session, [
    {
      collection: 'user_settings',
      key,
      permission_read: 1,
      permission_write: 1,
      value: value as object,
    },
  ])
}
