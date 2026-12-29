import { useState, useEffect, useCallback } from 'react'
import { useKonpyuuTA } from '../../context/KonpyuuTAContext'
import { BlobAvatar } from './BlobAvatar'
import type { UserProfile, WallPost } from '../../types'

type Tab = 'wall' | 'info' | 'friends'

interface Friend {
  userId: string
  username: string
  displayName: string
  online: boolean
}

function timeAgo(timestamp: number): string {
  const diff = Math.floor((Date.now() - timestamp) / 1000)

  if (diff < 60) return `${diff}s`
  if (diff < 3600) return `${Math.floor(diff / 60)}m`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d`
  return `${Math.floor(diff / 2592000)}mo`
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// A little deterministic wobble so every photo and ribbon sits slightly differently, like pasted-in paper.
function tilt(seed: string, range = 3): number {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0
  return ((Math.abs(h) % 1000) / 1000 - 0.5) * 2 * range
}

function Photo({ seed = 'guest', src, large }: { seed?: string; src?: string; large?: boolean }) {
  return (
    <div className={`gb-photo${large ? ' gb-photo-large' : ''}`} style={{ ['--tilt' as string]: `${tilt(seed, large ? 3 : 4).toFixed(2)}deg` }}>
      <i className="gb-tape" aria-hidden="true" />
      <div className="gb-photo-frame">
        {src ? (
          <img src={src} alt="" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} />
        ) : (
          <BlobAvatar seed={seed} />
        )}
      </div>
    </div>
  )
}

/** Shown while loading and for errors: the closed book, with the message stamped on the cover. */
function ClosedBook({ children }: { children: React.ReactNode }) {
  return (
    <div className="gb-root">
      <div className="gb-cover">
        <div className="gb-cover-title">Guestbook</div>
        <div className="gb-cover-note">{children}</div>
      </div>
    </div>
  )
}

export function MutantBook() {
  const { socialService } = useKonpyuuTA()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [currentUsername, setCurrentUsername] = useState<string | null>(null)
  const [profileUserId, setProfileUserId] = useState<string | null>(null)
  const [profileData, setProfileData] = useState<UserProfile | null>(null)

  const [currentTab, setCurrentTab] = useState<Tab>('wall')
  const [wallPosts, setWallPosts] = useState<WallPost[]>([])
  const [wallCursor, setWallCursor] = useState<string | null>(null)
  const [friends, setFriends] = useState<Friend[]>([])

  const [composeText, setComposeText] = useState('')
  const [posting, setPosting] = useState(false)
  const [lookupInput, setLookupInput] = useState('')

  const isSelf = profileUserId === currentUserId

  // Load current user on mount
  useEffect(() => {
    if (!socialService) {
      setError('Social service not available')
      setLoading(false)
      return
    }

    const userId = socialService.getCurrentUserId()
    const username = socialService.getCurrentUsername()

    if (!userId) {
      setError('Not logged in')
      setLoading(false)
      return
    }

    setCurrentUserId(userId)
    setCurrentUsername(username)
    setProfileUserId(userId)
  }, [socialService])

  // Load profile when profileUserId changes
  useEffect(() => {
    if (!socialService || !profileUserId) return

    setLoading(true)
    setError(null)

    socialService.getUserProfile(profileUserId)
      .then((profile) => {
        setProfileData(profile)
        setLoading(false)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load profile')
        setLoading(false)
      })
  }, [socialService, profileUserId])

  // Load wall posts when profileUserId changes
  const loadWallPosts = useCallback(async () => {
    if (!socialService || !profileUserId) return

    try {
      const result = await socialService.getWallPosts(profileUserId)
      setWallPosts(result.posts)
      setWallCursor(result.cursor ?? null)
    } catch (err) {
      console.error('Failed to load wall posts:', err)
    }
  }, [socialService, profileUserId])

  // Load friends when tab changes to 'friends'
  const loadFriends = useCallback(async () => {
    if (!socialService) return

    try {
      const result = await socialService.listFriends()
      setFriends(result)
    } catch (err) {
      console.error('Failed to load friends:', err)
    }
  }, [socialService])

  useEffect(() => {
    if (currentTab === 'wall') {
      loadWallPosts()
    } else if (currentTab === 'friends') {
      loadFriends()
    }
  }, [currentTab, loadWallPosts, loadFriends])

  const handlePost = async () => {
    if (!socialService || !profileUserId || !composeText.trim() || posting) return

    setPosting(true)
    try {
      const post = await socialService.createWallPost(profileUserId, composeText.trim())
      setWallPosts((prev) => [post, ...prev])
      setComposeText('')
    } catch (err) {
      console.error('Failed to post:', err)
    } finally {
      setPosting(false)
    }
  }

  const handleDelete = async (postId: string) => {
    if (!socialService || !profileUserId) return
    if (!confirm('Delete this post?')) return

    try {
      await socialService.deleteWallPost(postId, profileUserId)
      setWallPosts((prev) => prev.filter((p) => p.postId !== postId))
    } catch (err) {
      console.error('Failed to delete:', err)
    }
  }

  const handleLookup = () => {
    const userId = lookupInput.trim()
    if (userId) {
      setProfileUserId(userId)
      setCurrentTab('wall')
      setLookupInput('')
    }
  }

  const goToProfile = (userId: string) => {
    setProfileUserId(userId)
    setCurrentTab('wall')
  }

  const goToMyProfile = () => {
    if (currentUserId) {
      setProfileUserId(currentUserId)
      setCurrentTab('wall')
    }
  }

  if (loading) return <ClosedBook>Opening the book…</ClosedBook>
  if (error === 'Not logged in') return <ClosedBook>Sign in to read and sign the guestbook.</ClosedBook>
  if (error) return <ClosedBook>{error}</ClosedBook>
  if (!profileData) return <ClosedBook>This book couldn&apos;t be found.</ClosedBook>

  const displayName = profileData.display_name || profileData.username || '???'
  const TABS: { id: Tab; label: string }[] = [
    { id: 'wall', label: 'Wall' },
    { id: 'info', label: 'Info' },
    { id: 'friends', label: 'Friends' },
  ]

  return (
    <div className="gb-root">
      <div className="gb-book">
        <nav className="gb-ribbons" aria-label="Guestbook sections">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className="gb-ribbon"
              data-tone={tab.id}
              aria-pressed={currentTab === tab.id}
              onClick={() => setCurrentTab(tab.id)}
            >
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* Left page: whose book this is */}
        <section className="gb-page gb-left" aria-label="Profile">
          <div className="gb-plate">✦ Guestbook ✦</div>
          <Photo seed={profileData.user_id} src={profileData.avatar_url || undefined} large />
          <h2 className="gb-name">{displayName}</h2>
          <div className="gb-handle">@{profileData.username || '???'}</div>
          {profileData.metadata.bio && <p className="gb-bio">{profileData.metadata.bio}</p>}
          {!isSelf && <button className="gb-pill gb-friend">+ Add friend</button>}

          <div className="gb-find">
            {!isSelf && (
              <button className="gb-link" onClick={goToMyProfile}>← Back to my book</button>
            )}
            <label className="gb-find-label" htmlFor="gb-lookup">Peek at another book</label>
            <div className="gb-find-row">
              <input
                id="gb-lookup"
                placeholder="user id…"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
              />
              <button className="gb-pill" onClick={handleLookup}>Go</button>
            </div>
          </div>
        </section>

        <i className="gb-spine" aria-hidden="true" />

        {/* Right page: the writing */}
        <section className="gb-page gb-right" aria-label={TABS.find((t) => t.id === currentTab)?.label}>
          {currentTab === 'wall' && (
            <div className="gb-wall">
              {currentUserId && (
                <div className="gb-sign">
                  <textarea
                    aria-label="Write an entry"
                    placeholder={isSelf ? 'Write something in your book…' : `Sign ${displayName}'s book…`}
                    value={composeText}
                    onChange={(e) => setComposeText(e.target.value)}
                  />
                  <button className="gb-seal" onClick={handlePost} disabled={!composeText.trim() || posting}>
                    {posting ? '…' : 'Sign'}
                  </button>
                </div>
              )}

              {wallPosts.length === 0 ? (
                <p className="gb-empty">No entries yet. Be the first to sign!</p>
              ) : (
                wallPosts.map((post) => (
                  <article key={post.postId} className="gb-entry">
                    <Photo seed={post.authorId} />
                    <div className="gb-entry-body">
                      <button className="gb-author" onClick={() => goToProfile(post.authorId)}>{post.authorUsername}</button>
                      <p className="gb-entry-text">{escapeHtml(post.content)}</p>
                      <div className="gb-entry-meta">
                        <span>{timeAgo(post.createdAt)} ago</span>
                        {post.authorId === currentUserId && (
                          <button className="gb-link" onClick={() => handleDelete(post.postId)}>tear out</button>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              )}

              {wallCursor && (
                <button className="gb-pill gb-more" onClick={loadWallPosts}>Turn the page</button>
              )}
            </div>
          )}

          {currentTab === 'info' && (
            <div className="gb-info">
              {profileData.metadata.bio && (
                <div className="gb-field"><div className="gb-label">Bio</div><div>{profileData.metadata.bio}</div></div>
              )}
              {profileData.metadata.favoriteSong && (
                <div className="gb-field"><div className="gb-label">Favorite song</div><div>{profileData.metadata.favoriteSong}</div></div>
              )}
              {profileData.metadata.links && profileData.metadata.links.length > 0 && (
                <div className="gb-field">
                  <div className="gb-label">Links</div>
                  {profileData.metadata.links.map((link, i) => (
                    <div key={i}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a></div>
                  ))}
                </div>
              )}
              {!profileData.metadata.bio && !profileData.metadata.favoriteSong && !profileData.metadata.links?.length && (
                <p className="gb-empty">Nothing written here yet.</p>
              )}
            </div>
          )}

          {currentTab === 'friends' && (
            <div className="gb-friends">
              {friends.length === 0 ? (
                <p className="gb-empty">No friends pasted in yet.</p>
              ) : (
                friends.map((friend) => (
                  <button key={friend.userId} className="gb-friend-card" onClick={() => goToProfile(friend.userId)}>
                    <Photo seed={friend.userId} />
                    <span className="gb-friend-name">{friend.displayName || friend.username}</span>
                    <span className={`gb-friend-status ${friend.online ? 'online' : 'offline'}`}>{friend.online ? 'online' : 'offline'}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
