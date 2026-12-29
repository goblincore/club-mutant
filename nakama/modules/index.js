// Nakama server-side runtime module for profile metadata, playlist persistence,
// direct messaging, and wall posts.
//
// RPCs:
//   update_profile    — merges validated fields into user metadata
//   get_profile       — returns user profile with metadata
//   list_playlists    — paginated list of user's playlists (cursor-based;
//                       pass include_items: false for metadata + trackCount only)
//   get_playlist      — full single playlist (id, name, items) by ID
//   save_playlist     — create or update a playlist
//   delete_playlist   — delete a playlist by ID
//   send_message      — send a DM to another user
//   list_conversations — list conversation partners with last message info
//   get_messages      — get messages for a conversation
//   mark_read         — mark a conversation as read
//   send_letter       — deliver a Postbox letter by username (idempotent draft ID)
//   list_letters      — list the caller’s letters (cursor-based)
//   update_letter     — read/trash/restore/delete the caller’s copy
//   create_wall_post  — post on a user's wall (friends-only)
//   get_wall_posts    — get posts on a user's wall (newest first)
//   delete_wall_post  — delete a wall post (author only)
//
// Metadata schema:
// {
//   bio: string          (max 200 chars)
//   favorite_song: string (max 100 chars)
//   links: Array<{ label: string, url: string }>  (max 3 entries)
//   background_url: string (max 500 chars)
// }
//
// Playlist storage (collection: 'playlists', key: playlist UUID):
// {
//   name: string           (max 60 chars)
//   items: PlaylistTrack[] (max 500 items)
//   createdAt: number      (epoch ms)
//   updatedAt: number      (epoch ms)
// }

var MAX_BIO = 200;
var MAX_SONG = 100;
var MAX_LINKS = 3;
var MAX_LABEL = 30;
var MAX_URL = 500;

function validateProfileInput(input) {
  var result = {};

  if (input.bio !== undefined) {
    if (typeof input.bio !== 'string') throw 'bio must be a string';
    result.bio = input.bio.trim().substring(0, MAX_BIO);
  }

  if (input.favorite_song !== undefined) {
    if (typeof input.favorite_song !== 'string') throw 'favorite_song must be a string';
    result.favorite_song = input.favorite_song.trim().substring(0, MAX_SONG);
  }

  if (input.links !== undefined) {
    if (!Array.isArray(input.links)) throw 'links must be an array';
    result.links = input.links.slice(0, MAX_LINKS).map(function (link) {
      if (!link.label || typeof link.url !== 'string' || !/^https?:\/\//i.test(link.url)) throw 'each link must have label and url';
      return {
        label: String(link.label).trim().substring(0, MAX_LABEL),
        url: String(link.url).trim().substring(0, MAX_URL),
      };
    });
  }

  if (input.background_url !== undefined) {
    if (typeof input.background_url !== 'string') throw 'background_url must be a string';
    if (input.background_url && !/^https?:\/\//i.test(input.background_url)) throw 'background_url must use http or https';
    result.background_url = input.background_url.trim().substring(0, MAX_URL);
  }

  return result;
}

var updateProfileRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var validated = validateProfileInput(input);

  var account = nk.accountGetId(ctx.userId);
  var current = {};
  if (account.user && account.user.metadata) {
    current = account.user.metadata;
  }

  // Merge: validated fields overwrite, rest preserved
  var merged = {};
  for (var k in current) {
    if (current.hasOwnProperty(k)) merged[k] = current[k];
  }
  for (var k in validated) {
    if (validated.hasOwnProperty(k)) merged[k] = validated[k];
  }

  // accountUpdateId(userId, username, displayName, timezone, location, langTag, avatarUrl, metadata)
  nk.accountUpdateId(ctx.userId, null, null, null, null, null, null, merged);

  logger.info('Profile metadata updated for user %s', ctx.userId);
  return JSON.stringify({ success: true, metadata: merged });
};

var getProfileRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input = {};
  if (payload) {
    try {
      input = JSON.parse(payload);
    } catch (e) {
      throw 'Invalid JSON payload';
    }
  }

  var targetUserId = input.user_id || ctx.userId;

  var account = nk.accountGetId(targetUserId);
  if (!account || !account.user) {
    throw 'User not found';
  }

  return JSON.stringify({
    user_id: account.user.userId,
    username: account.user.username,
    display_name: account.user.displayName || '',
    avatar_url: account.user.avatarUrl || '',
    metadata: account.user.metadata || {},
  });
};

// ─── Rate Limiting ──────────────────────────────────────────────────

var RATE_LIMIT_COLLECTION = 'rate_limits';
var SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';
var REG_LIMIT_WINDOW_SEC = 3600;   // 1 hour window
var REG_LIMIT_MAX = 5;             // 5 registrations per IP per hour
var LOGIN_LIMIT_WINDOW_SEC = 300;  // 5 minute window
var LOGIN_LIMIT_MAX = 10;          // 10 login attempts per IP per 5 min

function checkRateLimit(nk, logger, ip, limitType, windowSec, maxAttempts) {
  var key = limitType + '_' + ip.replace(/[^a-zA-Z0-9]/g, '_');
  var now = Math.floor(Date.now() / 1000);

  var objects = nk.storageRead([{
    collection: RATE_LIMIT_COLLECTION,
    key: key,
    userId: SYSTEM_USER_ID
  }]);

  var record = null;
  if (objects && objects.length > 0 && objects[0].value) {
    record = objects[0].value;
  }

  if (record && (now - record.windowStart) < windowSec) {
    if (record.count >= maxAttempts) {
      logger.warn('Rate limit exceeded: %s ip=%s count=%d', limitType, ip, record.count);
      return false;
    }
    record.count = record.count + 1;
  } else {
    record = { windowStart: now, count: 1 };
  }

  try { nk.storageWrite([{
    collection: RATE_LIMIT_COLLECTION,
    key: key,
    userId: SYSTEM_USER_ID,
    value: record,
    version: objects && objects.length > 0 ? objects[0].version : '*',
    permissionRead: 0,
    permissionWrite: 0
  }]); } catch (e) {
    // Concurrent attempts cannot overwrite one another's quota reservation.
    return false;
  }

  return true;
}

var beforeAuthenticateEmail = function (ctx, logger, nk, data) {
  var ip = ctx.clientIp || 'unknown';

  if (data.create) {
    if (!checkRateLimit(nk, logger, ip, 'register', REG_LIMIT_WINDOW_SEC, REG_LIMIT_MAX)) {
      throw 'Too many registration attempts. Please try again later.';
    }
  } else {
    if (!checkRateLimit(nk, logger, ip, 'login', LOGIN_LIMIT_WINDOW_SEC, LOGIN_LIMIT_MAX)) {
      throw 'Too many login attempts. Please try again later.';
    }
  }

  return data;
};

var beforeAuthenticateDevice = function (ctx, logger, nk, data) {
  if (!checkRateLimit(nk, logger, ctx.clientIp || 'unknown', 'device', 3600, 30)) {
    throw { message: 'Too many device authentication attempts', code: 8 };
  }
  return data;
};

// ─── Playlist Persistence ───────────────────────────────────────────

var PLAYLIST_COLLECTION = 'playlists';
var MAX_PLAYLISTS = 100;
var MAX_TRACKS_PER_PLAYLIST = 500;
var MAX_PLAYLIST_NAME = 60;
var PLAYLIST_PAGE_SIZE = 20;
var MAX_TRACK_TITLE = 200;
var MAX_TRACK_LINK = 500;

function validatePlaylistItems(items) {
  if (!Array.isArray(items)) throw 'items must be an array';
  var validated = items.slice(0, MAX_TRACKS_PER_PLAYLIST);
  return validated.map(function (item, idx) {
    if (!item || typeof item !== 'object') throw 'item at index ' + idx + ' is invalid';
    if (typeof item.id !== 'string' || !item.id) throw 'item.id is required at index ' + idx;
    if (typeof item.title !== 'string') throw 'item.title must be a string at index ' + idx;
    if (typeof item.link !== 'string') throw 'item.link must be a string at index ' + idx;
    var duration = typeof item.duration === 'number' ? item.duration : 0;
    return {
      id: item.id,
      title: item.title.substring(0, MAX_TRACK_TITLE),
      link: item.link.substring(0, MAX_TRACK_LINK),
      duration: duration
    };
  });
}

function countUserPlaylists(nk, userId) {
  var count = 0;
  var cursor = '';
  do {
    var result = nk.storageList(userId, PLAYLIST_COLLECTION, PLAYLIST_PAGE_SIZE, cursor);
    var objects = result.objects || result || [];
    if (Array.isArray(objects)) {
      count += objects.length;
    }
    cursor = result.cursor || '';
  } while (cursor);
  return count;
}

var listPlaylistsRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input = {};
  if (payload) {
    try {
      input = JSON.parse(payload);
    } catch (e) {
      throw 'Invalid JSON payload';
    }
  }

  var cursor = input.cursor || '';
  // include_items defaults to true for backward compatibility; pass false
  // to get lightweight metadata (with trackCount) for lazy item loading.
  var includeItems = input.include_items !== false;
  var result = nk.storageList(ctx.userId, PLAYLIST_COLLECTION, PLAYLIST_PAGE_SIZE, cursor);
  var objects = result.objects || result || [];

  var playlists = [];
  if (Array.isArray(objects)) {
    for (var i = 0; i < objects.length; i++) {
      var obj = objects[i];
      var val = obj.value || {};
      var items = val.items || [];
      var entry = {
        id: obj.key,
        name: val.name || '',
        createdAt: val.createdAt || 0,
        updatedAt: val.updatedAt || 0
      };
      if (includeItems) {
        entry.items = items;
      } else {
        entry.trackCount = items.length;
      }
      playlists.push(entry);
    }
  }

  var nextCursor = result.cursor || null;

  return JSON.stringify({
    playlists: playlists,
    cursor: nextCursor
  });
};

var getPlaylistRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  if (typeof input.id !== 'string' || !input.id) throw 'id is required';

  var result = nk.storageRead([{
    collection: PLAYLIST_COLLECTION,
    key: input.id,
    userId: ctx.userId
  }]);

  if (!result || result.length === 0 || !result[0].value) {
    throw 'Playlist not found';
  }

  var val = result[0].value;
  return JSON.stringify({
    playlist: {
      id: input.id,
      name: val.name || '',
      items: val.items || [],
      createdAt: val.createdAt || 0,
      updatedAt: val.updatedAt || 0
    }
  });
};

var savePlaylistRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  if (typeof input.id !== 'string' || !input.id) throw 'id is required';
  if (typeof input.name !== 'string' || !input.name.trim()) throw 'name is required';

  var name = input.name.trim().substring(0, MAX_PLAYLIST_NAME);
  var items = validatePlaylistItems(input.items || []);

  // Check if this is an existing playlist or new
  var existing = nk.storageRead([{
    collection: PLAYLIST_COLLECTION,
    key: input.id,
    userId: ctx.userId
  }]);

  var now = Date.now();
  var createdAt = now;

  if (existing && existing.length > 0 && existing[0].value) {
    createdAt = existing[0].value.createdAt || now;
  } else {
    // New playlist — enforce limit
    var count = countUserPlaylists(nk, ctx.userId);
    if (count >= MAX_PLAYLISTS) {
      throw 'Playlist limit reached (max ' + MAX_PLAYLISTS + ')';
    }
  }

  var value = {
    name: name,
    items: items,
    createdAt: createdAt,
    updatedAt: now
  };

  nk.storageWrite([{
    collection: PLAYLIST_COLLECTION,
    key: input.id,
    userId: ctx.userId,
    value: value,
    permissionRead: 1,
    permissionWrite: 0
  }]);

  logger.info('Playlist saved for user %s: %s (%d tracks)', ctx.userId, input.id, items.length);
  return JSON.stringify({
    success: true,
    playlist: {
      id: input.id,
      name: name,
      items: items,
      createdAt: createdAt,
      updatedAt: now
    }
  });
};

var deletePlaylistRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  if (typeof input.id !== 'string' || !input.id) throw 'id is required';

  nk.storageDelete([{
    collection: PLAYLIST_COLLECTION,
    key: input.id,
    userId: ctx.userId
  }]);

  logger.info('Playlist deleted for user %s: %s', ctx.userId, input.id);
  return JSON.stringify({ success: true });
};

// ─── Direct Messaging ───────────────────────────────────────────────

var DM_MESSAGES_COLLECTION = 'dm_messages';
var DM_CONVERSATIONS_COLLECTION = 'dm_conversations';
var DM_MAX_SUBJECT = 100;
var DM_MAX_BODY = 2000;
var DM_RATE_LIMIT_WINDOW = 60;  // seconds
var DM_RATE_LIMIT_MAX = 10;     // messages per window
var DM_PAGE_SIZE = 50;
var DM_NOTIFICATION_CODE = 100;

/**
 * send_message RPC — send a DM to another user.
 * Writes two copies (sender + recipient), updates conversation indexes,
 * and sends a Nakama notification to the recipient.
 *
 * Input: { recipient_id, subject, body }
 * Output: { messageId, createdAt }
 */
var sendMessageRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var recipientId = input.recipient_id;
  var subject = input.subject;
  var body = input.body;

  if (!recipientId || typeof recipientId !== 'string') throw 'recipient_id is required';
  if (!subject || typeof subject !== 'string') throw 'subject is required';
  if (!body || typeof body !== 'string') throw 'body is required';

  subject = subject.trim().substring(0, DM_MAX_SUBJECT);
  body = body.trim().substring(0, DM_MAX_BODY);

  if (!subject) throw 'subject cannot be empty';
  if (!body) throw 'body cannot be empty';

  // Prevent sending to self
  if (recipientId === ctx.userId) throw 'Cannot message yourself';

  // Rate limit
  if (!checkRateLimit(nk, logger, ctx.userId, 'dm_send', DM_RATE_LIMIT_WINDOW, DM_RATE_LIMIT_MAX)) {
    throw 'Too many messages. Please wait before sending more.';
  }

  // Verify recipient exists
  var recipientAccount;
  try {
    recipientAccount = nk.accountGetId(recipientId);
  } catch (e) {
    throw 'Recipient not found';
  }
  if (!recipientAccount || !recipientAccount.user) throw 'Recipient not found';

  var senderAccount = nk.accountGetId(ctx.userId);
  var senderUsername = (senderAccount.user && senderAccount.user.username) || 'Unknown';
  var recipientUsername = recipientAccount.user.username || 'Unknown';

  var messageId = nk.uuidv4();
  var now = Date.now();
  // Zero-padded timestamp for lexicographic sorting
  var tsKey = ('0000000000000' + now).slice(-13) + '_' + messageId;

  var messageValue = {
    messageId: messageId,
    senderId: ctx.userId,
    recipientId: recipientId,
    senderUsername: senderUsername,
    recipientUsername: recipientUsername,
    subject: subject,
    body: body,
    createdAt: now,
    read: false
  };

  // Write sender copy (read=true) and recipient copy (read=false)
  var senderCopy = {};
  for (var k in messageValue) {
    if (messageValue.hasOwnProperty(k)) senderCopy[k] = messageValue[k];
  }
  senderCopy.read = true;

  nk.storageWrite([
    {
      collection: DM_MESSAGES_COLLECTION,
      key: tsKey,
      userId: ctx.userId,
      value: senderCopy,
      permissionRead: 1,
      permissionWrite: 0
    },
    {
      collection: DM_MESSAGES_COLLECTION,
      key: tsKey,
      userId: recipientId,
      value: messageValue,
      permissionRead: 1,
      permissionWrite: 0
    }
  ]);

  // Update conversation indexes for both users
  var preview = body.substring(0, 80);

  // Sender's conversation index (with recipient)
  updateConversationIndex(nk, ctx.userId, recipientId, recipientUsername, preview, now, 0);
  // Recipient's conversation index (with sender) — increment unread
  updateConversationIndex(nk, recipientId, ctx.userId, senderUsername, preview, now, 1);

  // Send notification to recipient
  try {
    nk.notificationSend(
      recipientId,
      'New message from ' + senderUsername,
      {
        messageId: messageId,
        senderId: ctx.userId,
        senderUsername: senderUsername,
        subject: subject,
        body: body,
        createdAt: now,
        preview: preview
      },
      DM_NOTIFICATION_CODE,
      ctx.userId,
      false
    );
  } catch (e) {
    logger.warn('Failed to send DM notification: %s', e);
  }

  logger.info('DM sent from %s to %s: %s', ctx.userId, recipientId, messageId);
  return JSON.stringify({ messageId: messageId, createdAt: now });
};

/**
 * Update or create a conversation index entry.
 * If incrementUnread > 0, adds to existing unreadCount.
 */
function updateConversationIndex(nk, userId, otherUserId, otherUsername, preview, timestamp, incrementUnread) {
  var existing = nk.storageRead([{
    collection: DM_CONVERSATIONS_COLLECTION,
    key: otherUserId,
    userId: userId
  }]);

  var unreadCount = incrementUnread;
  if (existing && existing.length > 0 && existing[0].value) {
    unreadCount = (existing[0].value.unreadCount || 0) + incrementUnread;
  }

  nk.storageWrite([{
    collection: DM_CONVERSATIONS_COLLECTION,
    key: otherUserId,
    userId: userId,
    value: {
      otherUserId: otherUserId,
      otherUsername: otherUsername,
      lastMessagePreview: preview,
      lastMessageAt: timestamp,
      unreadCount: unreadCount
    },
    permissionRead: 1,
    permissionWrite: 0
  }]);
}

/**
 * list_conversations RPC — list conversation partners with last message info.
 *
 * Input: { cursor? }
 * Output: { conversations: ConversationSummary[], cursor? }
 */
var listConversationsRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input = {};
  if (payload) {
    try {
      input = JSON.parse(payload);
    } catch (e) {
      throw 'Invalid JSON payload';
    }
  }

  var cursor = input.cursor || '';
  var result = nk.storageList(ctx.userId, DM_CONVERSATIONS_COLLECTION, DM_PAGE_SIZE, cursor);
  var objects = result.objects || result || [];

  var conversations = [];
  if (Array.isArray(objects)) {
    for (var i = 0; i < objects.length; i++) {
      var val = objects[i].value || {};
      conversations.push({
        otherUserId: val.otherUserId || objects[i].key || '',
        otherUsername: val.otherUsername || '',
        lastMessagePreview: val.lastMessagePreview || '',
        lastMessageAt: val.lastMessageAt || 0,
        unreadCount: val.unreadCount || 0
      });
    }
  }

  // Sort by most recent first
  conversations.sort(function (a, b) { return b.lastMessageAt - a.lastMessageAt; });

  return JSON.stringify({
    conversations: conversations,
    cursor: result.cursor || null
  });
};

/**
 * get_messages RPC — get messages for a conversation with a specific user.
 * Scans owner storage pages and filters by partner. Keys are timestamp-based.
 * The cursor advances through the owner collection, including empty filtered pages.
 *
 * Input: { other_user_id, cursor? }
 * Output: { messages: MailMessage[], cursor? }
 */
var getMessagesRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var otherUserId = input.other_user_id;
  if (!otherUserId) throw 'other_user_id is required';

  var cursor = input.cursor || '';
  var allMessages = [];
  var nextCursor = cursor;

  // Scan through messages and filter by conversation partner
  // We may need multiple pages since not all messages are with this partner
  var scanned = 0;
  var maxScans = 5; // Prevent runaway scanning

  while (scanned < maxScans) {
    var result = nk.storageList(ctx.userId, DM_MESSAGES_COLLECTION, DM_PAGE_SIZE, nextCursor);
    var objects = result.objects || result || [];

    if (!Array.isArray(objects) || objects.length === 0) {
      nextCursor = '';
      break;
    }

    for (var i = 0; i < objects.length; i++) {
      var msg = objects[i].value || {};
      // Match if the other user is either sender or recipient
      var isMatch = (msg.senderId === otherUserId || msg.recipientId === otherUserId);
      if (isMatch) {
        allMessages.push(msg);
      }
    }

    nextCursor = result.cursor || '';
    scanned++;

    // Stop if we have enough messages or no more pages
    if (allMessages.length >= DM_PAGE_SIZE || !nextCursor) break;
  }

  // Messages are already in chronological order (keys are timestamp-based)
  // Reverse so newest first
  allMessages.reverse();

  // Return every match scanned: trimming here would skip messages forever,
  // because nextCursor already points past the entire storage page.

  return JSON.stringify({
    messages: allMessages,
    cursor: nextCursor || null
  });
};

/**
 * mark_read RPC — mark a conversation as read.
 * Resets unread count on the conversation index.
 *
 * Input: { other_user_id }
 * Output: { success: true }
 */
var markReadRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var otherUserId = input.other_user_id;
  if (!otherUserId) throw 'other_user_id is required';

  // Read existing conversation index
  var existing = nk.storageRead([{
    collection: DM_CONVERSATIONS_COLLECTION,
    key: otherUserId,
    userId: ctx.userId
  }]);

  if (existing && existing.length > 0 && existing[0].value) {
    var val = existing[0].value;
    val.unreadCount = 0;

    nk.storageWrite([{
      collection: DM_CONVERSATIONS_COLLECTION,
      key: otherUserId,
      userId: ctx.userId,
      value: val,
      permissionRead: 1,
      permissionWrite: 0
    }]);
  }

  return JSON.stringify({ success: true });
};

// ─── Wall Posts ─────────────────────────────────────────────────────

var WALL_POSTS_COLLECTION = 'wall_posts';
var WALL_MAX_CONTENT = 500;
var WALL_RATE_LIMIT_WINDOW = 60;
var WALL_RATE_LIMIT_MAX = 5;
var WALL_PAGE_SIZE = 20;
var WALL_NOTIFICATION_CODE = 101;

/**
 * create_wall_post RPC — post on a user's wall.
 * Friends-only unless posting on own wall.
 *
 * Input: { target_user_id, content }
 * Output: { postId, createdAt }
 */
var createWallPostRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var targetUserId = input.target_user_id;
  var content = input.content;

  if (!targetUserId || typeof targetUserId !== 'string') throw 'target_user_id is required';
  if (!content || typeof content !== 'string') throw 'content is required';

  content = content.trim().substring(0, WALL_MAX_CONTENT);
  if (!content) throw 'content cannot be empty';

  // Verify target user exists
  var targetAccount;
  try {
    targetAccount = nk.accountGetId(targetUserId);
  } catch (e) {
    throw 'Target user not found';
  }
  if (!targetAccount || !targetAccount.user) throw 'Target user not found';

  // If not posting on own wall, verify friendship
  if (targetUserId !== ctx.userId) {
    var friends = nk.friendsList(ctx.userId, 100, null, 0);
    var friendList = (friends && friends.friends) ? friends.friends : (Array.isArray(friends) ? friends : []);
    var isFriend = false;
    for (var i = 0; i < friendList.length; i++) {
      var f = friendList[i];
      var friendId = (f.user && f.user.id) ? f.user.id : (f.userId || '');
      if (friendId === targetUserId) {
        isFriend = true;
        break;
      }
    }
    if (!isFriend) throw 'You must be friends to post on this wall';
  }

  // Rate limit
  if (!checkRateLimit(nk, logger, ctx.userId, 'wall_post', WALL_RATE_LIMIT_WINDOW, WALL_RATE_LIMIT_MAX)) {
    throw 'Too many posts. Please wait before posting again.';
  }

  var authorAccount = nk.accountGetId(ctx.userId);
  var authorUsername = (authorAccount.user && authorAccount.user.username) || 'Unknown';

  var postId = nk.uuidv4();
  var now = Date.now();
  var tsKey = ('0000000000000' + now).slice(-13) + '_' + postId;

  var postValue = {
    postId: postId,
    authorId: ctx.userId,
    authorUsername: authorUsername,
    targetUserId: targetUserId,
    content: content,
    createdAt: now
  };

  nk.storageWrite([{
    collection: WALL_POSTS_COLLECTION,
    key: tsKey,
    userId: targetUserId,
    value: postValue,
    permissionRead: 2,
    permissionWrite: 0
  }]);

  // Notify target user (skip if self-post)
  if (targetUserId !== ctx.userId) {
    try {
      nk.notificationSend(
        targetUserId,
        authorUsername + ' posted on your wall',
        {
          postId: postId,
          authorId: ctx.userId,
          authorUsername: authorUsername,
          preview: content.substring(0, 80)
        },
        WALL_NOTIFICATION_CODE,
        ctx.userId,
        false
      );
    } catch (e) {
      logger.warn('Failed to send wall post notification: %s', e);
    }
  }

  logger.info('Wall post created by %s on wall of %s: %s', ctx.userId, targetUserId, postId);
  return JSON.stringify({ postId: postId, createdAt: now });
};

/**
 * get_wall_posts RPC — get posts on a user's wall.
 *
 * Input: { target_user_id, cursor? }
 * Output: { posts: WallPost[], cursor? }
 */
var getWallPostsRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var targetUserId = input.target_user_id;
  if (!targetUserId || typeof targetUserId !== 'string') throw 'target_user_id is required';

  var cursor = input.cursor || '';
  var result = nk.storageList(targetUserId, WALL_POSTS_COLLECTION, WALL_PAGE_SIZE, cursor);
  var objects = result.objects || result || [];

  var posts = [];
  if (Array.isArray(objects)) {
    for (var i = 0; i < objects.length; i++) {
      var val = objects[i].value || {};
      posts.push({
        postId: val.postId || '',
        authorId: val.authorId || '',
        authorUsername: val.authorUsername || '',
        targetUserId: val.targetUserId || '',
        content: val.content || '',
        createdAt: val.createdAt || 0
      });
    }
  }

  // Reverse for newest-first (storageList returns oldest first by key)
  posts.reverse();

  return JSON.stringify({
    posts: posts,
    cursor: result.cursor || null
  });
};

/**
 * delete_wall_post RPC — delete a post from a wall (author only).
 *
 * Input: { post_id, target_user_id }
 * Output: { success: true }
 */
var deleteWallPostRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input;
  try {
    input = JSON.parse(payload);
  } catch (e) {
    throw 'Invalid JSON payload';
  }

  var postId = input.post_id;
  var targetUserId = input.target_user_id;

  if (!postId || typeof postId !== 'string') throw 'post_id is required';
  if (!targetUserId || typeof targetUserId !== 'string') throw 'target_user_id is required';

  // Scan wall posts for the target user to find the post
  var foundKey = '';
  var scanCursor = '';
  var maxScans = 10;
  var scanned = 0;

  while (scanned < maxScans) {
    var result = nk.storageList(targetUserId, WALL_POSTS_COLLECTION, WALL_PAGE_SIZE, scanCursor);
    var objects = result.objects || result || [];

    if (!Array.isArray(objects) || objects.length === 0) break;

    for (var i = 0; i < objects.length; i++) {
      var val = objects[i].value || {};
      if (val.postId === postId) {
        // Verify author
        if (val.authorId !== ctx.userId) {
          throw 'Only the author can delete this post';
        }
        foundKey = objects[i].key;
        break;
      }
    }

    if (foundKey) break;

    scanCursor = result.cursor || '';
    if (!scanCursor) break;
    scanned++;
  }

  if (!foundKey) throw 'Post not found';

  nk.storageDelete([{
    collection: WALL_POSTS_COLLECTION,
    key: foundKey,
    userId: targetUserId
  }]);

  logger.info('Wall post deleted by %s: %s from wall of %s', ctx.userId, postId, targetUserId);
  return JSON.stringify({ success: true });
};

// ─── Postbox letters (independent from Messenger conversations) ──────
var LETTER_COLLECTION = 'postbox_letters';
var LETTER_RECEIPTS = 'postbox_receipts';
var LETTER_MAX_BODY = 10000;

function letterInput(ctx, payload) {
  if (!ctx.userId) throw 'Sign in to use Postbox';
  var input;
  try { input = JSON.parse(payload || '{}'); } catch (e) { throw 'Invalid JSON payload'; }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw 'Invalid payload';
  return input;
}
function letterObject(nk, owner, id) {
  var objects = nk.storageRead([{ collection: LETTER_COLLECTION, key: id, userId: owner }]);
  return objects && objects.length ? objects[0] : null;
}
function savedLetterResponse(letter, input) {
  if (!letter) throw 'This letter was already delivered. Start a new letter.';
  if (letter.subject !== input.subject.trim() || letter.body !== input.body.trim() || letter.to !== input.to.trim().replace(/^@/, '')) throw 'An earlier version was already delivered. Your edits are still saved; start a new letter to send them.';
  return JSON.stringify({ letter: letter });
}
var sendLetterRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input = letterInput(ctx, payload);
  if (typeof input.request_id !== 'string' || !/^[a-f0-9-]{36}$/.test(input.request_id)) throw 'Invalid letter request';
  if (typeof input.to !== 'string' || !input.to.trim() || input.to.length > 128) throw 'Enter a Club Mutant username';
  if (typeof input.subject !== 'string' || !input.subject.trim() || input.subject.length > 100) throw 'Subject must be between 1 and 100 characters';
  if (typeof input.body !== 'string' || !input.body.trim() || input.body.length > LETTER_MAX_BODY) throw 'Letter must be between 1 and 10000 characters';
  var id = ctx.userId + '_' + input.request_id;
  // A separate receipt survives deleting the sender's copy, so retries never deliver twice.
  var receipts = nk.storageRead([{ collection: LETTER_RECEIPTS, key: input.request_id, userId: ctx.userId }]);
  if (receipts && receipts.length) {
    var sent = letterObject(nk, ctx.userId, id);
    return savedLetterResponse(sent ? sent.value : null, input);
  }
  var users = nk.usersGetUsername([input.to.trim().replace(/^@/, '')]);
  if (!users || !users.length) throw 'That username could not be found';
  var recipient = users[0];
  if (!recipient.userId) throw 'Recipient not found';
  if (recipient.userId === ctx.userId) throw 'Choose someone other than yourself';
  if (!checkRateLimit(nk, logger, ctx.userId, 'postbox_send', 60, 10)) throw 'Too many letters. Please wait a little before sending more.';
  var sender = nk.accountGetId(ctx.userId).user;
  var now = Date.now();
  var senderCopy = { id: id, from: sender.username, to: recipient.username, subject: input.subject.trim(), body: input.body.trim(), read: true, folder: 'sent', originalFolder: 'sent', createdAt: now, delivered: true };
  var recipientCopy = {};
  for (var k in senderCopy) if (senderCopy.hasOwnProperty(k)) recipientCopy[k] = senderCopy[k];
  recipientCopy.read = false;
  recipientCopy.folder = 'inbox';
  recipientCopy.originalFolder = 'inbox';
  try {
    nk.storageWrite([
      { collection: LETTER_COLLECTION, key: id, userId: ctx.userId, value: senderCopy, version: '*', permissionRead: 1, permissionWrite: 0 },
      { collection: LETTER_COLLECTION, key: id, userId: recipient.userId, value: recipientCopy, version: '*', permissionRead: 1, permissionWrite: 0 },
      { collection: LETTER_RECEIPTS, key: input.request_id, userId: ctx.userId, value: { id: id, createdAt: now }, version: '*', permissionRead: 0, permissionWrite: 0 }
    ]);
  } catch (e) {
    // Two concurrent retries can race the create-only write. Return the winner.
    var winner = letterObject(nk, ctx.userId, id);
    if (winner) return savedLetterResponse(winner.value, input);
    throw e;
  }
  try {
    nk.notificationSend(recipient.userId, 'A letter from ' + sender.username, { letterId: id }, 101, ctx.userId, false);
  } catch (e) { logger.warn('Postbox notification failed: %s', String(e)); }
  return JSON.stringify({ letter: senderCopy });
};
var listLettersRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input = letterInput(ctx, payload);
  if (input.cursor !== undefined && typeof input.cursor !== 'string') throw 'Invalid cursor';
  var result = nk.storageList(ctx.userId, LETTER_COLLECTION, 50, input.cursor || '');
  var objects = result.objects || [];
  var letters = [];
  for (var i = 0; i < objects.length; i++) letters.push(objects[i].value);
  return JSON.stringify({ letters: letters, cursor: result.cursor || '' });
};
var updateLetterRpc = function (ctx, logger, nk, payload) {
  requireUserSession(ctx, payload);
  var input = letterInput(ctx, payload);
  if (typeof input.id !== 'string' || input.id.length > 100) throw 'Invalid letter';
  var object = letterObject(nk, ctx.userId, input.id);
  if (!object) throw 'Letter not found';
  var letter = object.value;
  if (input.action === 'read') letter.read = true;
  else if (input.action === 'trash') letter.folder = 'trash';
  else if (input.action === 'restore') {
    if (letter.folder !== 'trash') throw 'This letter is not in Trash';
    letter.folder = letter.originalFolder;
  } else if (input.action === 'delete') {
    if (letter.folder !== 'trash') throw 'Move the letter to Trash before deleting it';
    nk.storageDelete([{ collection: LETTER_COLLECTION, key: input.id, userId: ctx.userId, version: object.version }]);
    return JSON.stringify({ letter: null });
  } else throw 'Unknown letter action';
  nk.storageWrite([{ collection: LETTER_COLLECTION, key: input.id, userId: ctx.userId, value: letter, version: object.version, permissionRead: 1, permissionWrite: 0 }]);
  return JSON.stringify({ letter: letter });
};

// ─── InitModule ─────────────────────────────────────────────────────

// User RPCs require a verified Nakama session even when invoked with http_key.
function requireUserSession(ctx, payload) {
  if (!ctx.userId) throw { message: 'Authentication required', code: 16 };
  if (payload && payload.length > 262144) throw { message: 'Payload too large', code: 3 };
}

// These collections are exclusively written through validated runtime RPCs.
// Also protects existing playlists whose old permissionWrite value was 1.
function protectedStorage(ctx, logger, nk, request) {
  var objects = request.objects || request.objectIds || [];
  for (var i = 0; i < objects.length; i++) {
    if (objects[i].collection === 'user_settings') {
      if (objects[i].value && objects[i].value.length > 16384) throw { message: 'Setting too large', code: 3 };
      if (objects[i].permissionRead !== undefined) objects[i].permissionRead = 1;
      if (objects[i].permissionWrite !== undefined) objects[i].permissionWrite = 1;
      continue;
    }
    throw { message: 'Use application RPCs for storage mutations', code: 7 };
  }
  return request;
}

function validateAccountUpdate(ctx, logger, nk, request) {
  if (request.metadata !== undefined) throw { message: 'Use update_profile for metadata', code: 7 };
  if (request.avatarUrl && !/^https?:\/\//i.test(request.avatarUrl)) throw { message: 'Invalid avatar URL', code: 3 };
  return request;
}

var InitModule = function (ctx, logger, nk, initializer) {
  initializer.registerRpc('update_profile', updateProfileRpc);
  initializer.registerRpc('get_profile', getProfileRpc);
  initializer.registerRpc('list_playlists', listPlaylistsRpc);
  initializer.registerRpc('get_playlist', getPlaylistRpc);
  initializer.registerRpc('save_playlist', savePlaylistRpc);
  initializer.registerRpc('delete_playlist', deletePlaylistRpc);
  initializer.registerRpc('send_message', sendMessageRpc);
  initializer.registerRpc('list_conversations', listConversationsRpc);
  initializer.registerRpc('get_messages', getMessagesRpc);
  initializer.registerRpc('mark_read', markReadRpc);
  initializer.registerRpc('send_letter', sendLetterRpc);
  initializer.registerRpc('list_letters', listLettersRpc);
  initializer.registerRpc('update_letter', updateLetterRpc);
  initializer.registerRpc('create_wall_post', createWallPostRpc);
  initializer.registerRpc('get_wall_posts', getWallPostsRpc);
  initializer.registerRpc('delete_wall_post', deleteWallPostRpc);
  initializer.registerBeforeWriteStorageObjects(protectedStorage);
  initializer.registerBeforeDeleteStorageObjects(protectedStorage);
  initializer.registerBeforeUpdateAccount(validateAccountUpdate);
  initializer.registerBeforeAuthenticateEmail(beforeAuthenticateEmail);
  initializer.registerBeforeAuthenticateDevice(beforeAuthenticateDevice);
  logger.info('Modules loaded: RPCs (update_profile, get_profile, list_playlists, get_playlist, save_playlist, delete_playlist, send_message, list_conversations, get_messages, mark_read, send_letter, list_letters, update_letter, create_wall_post, get_wall_posts, delete_wall_post), hooks (beforeAuthenticateEmail)');
};
