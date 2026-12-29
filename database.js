const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

const dir = path.dirname(config.DB_PATH);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const db = new Database(config.DB_PATH);
db.pragma('journal_mode = WAL');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (chat_id INTEGER, user_id INTEGER, PRIMARY KEY (chat_id, user_id));

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  chat_id INTEGER,
  last_seen INTEGER,
  bot_banned INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS chats (
  id INTEGER PRIMARY KEY,
  title TEXT,
  force_join_target TEXT,
  force_join_enabled INTEGER DEFAULT 0,
  force_join_last_alert INTEGER DEFAULT 0,
  links_mode TEXT DEFAULT 'on',
  locked INTEGER DEFAULT 0,
  max_warns INTEGER DEFAULT 3,
  welcome_text TEXT,
  antiflood_limit INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS gbans (
  user_id INTEGER PRIMARY KEY,
  reason TEXT,
  by_id INTEGER,
  at INTEGER
);

CREATE TABLE IF NOT EXISTS resolved_entities (
  username TEXT PRIMARY KEY,
  type TEXT,
  checked_at INTEGER
);

CREATE TABLE IF NOT EXISTS clones (
  token TEXT PRIMARY KEY,
  owner_id INTEGER,
  bot_username TEXT,
  name TEXT,
  created_at INTEGER,
  active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS broadcast_log (
  date TEXT PRIMARY KEY,
  sent_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS msg_stats (
  date TEXT PRIMARY KEY,
  count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS approved_users (
  chat_id INTEGER,
  user_id INTEGER,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS warnings (
  chat_id INTEGER,
  user_id INTEGER,
  count INTEGER DEFAULT 0,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS filters (
  chat_id INTEGER,
  keyword TEXT,
  type TEXT,
  text TEXT,
  file_id TEXT,
  PRIMARY KEY (chat_id, keyword)
);

CREATE TABLE IF NOT EXISTS verifications (
  chat_id INTEGER,
  user_id INTEGER,
  code TEXT,
  verified INTEGER DEFAULT 0,
  created_at INTEGER,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS clone_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT,
  owner_id INTEGER,
  bot_username TEXT,
  name TEXT,
  requested_by INTEGER,
  status TEXT DEFAULT 'pending',
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS bot_chats (
  token TEXT,
  chat_id INTEGER,
  title TEXT,
  PRIMARY KEY (token, chat_id)
);
`;
db.exec(SCHEMA);

// A DB restored from an older version may lack columns: add whatever is missing.
const ref = new Database(':memory:');
ref.exec(SCHEMA);
for (const { name } of ref.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
  const have = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name));
  for (const c of ref.prepare(`PRAGMA table_info(${name})`).all()) {
    if (have.has(c.name)) continue;
    db.exec(`ALTER TABLE ${name} ADD COLUMN ${c.name} ${c.type}${c.dflt_value === null ? '' : ` DEFAULT ${c.dflt_value}`}`);
    console.log(`[db] added ${name}.${c.name}`);
  }
}
ref.close();

// Defensive migrations for chats DBs restored from before these columns existed.
function tryAlter(sql) {
  try { db.exec(sql); } catch { /* column already exists */ }
}
tryAlter(`ALTER TABLE chats ADD COLUMN max_warns INTEGER DEFAULT 3`);
tryAlter(`ALTER TABLE chats ADD COLUMN welcome_text TEXT`);
tryAlter(`ALTER TABLE chats ADD COLUMN antiflood_limit INTEGER DEFAULT 0`);

// ---------- users ----------
const upsertUserStmt = db.prepare(`
  INSERT INTO users (id, username, first_name, chat_id, last_seen, bot_banned)
  VALUES (@id, @username, @first_name, @chat_id, @last_seen, 0)
  ON CONFLICT(id) DO UPDATE SET
    username=excluded.username,
    first_name=excluded.first_name,
    chat_id=excluded.chat_id,
    last_seen=excluded.last_seen
`);
function upsertUser(user, chatId) {
  upsertUserStmt.run({
    id: user.id,
    username: user.username || null,
    first_name: user.first_name || '',
    chat_id: chatId || null,
    last_seen: Math.floor(Date.now() / 1000)
  });
}

function findUserByUsername(username) {
  const clean = username.replace('@', '').toLowerCase();
  return db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(clean);
}

function getUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

function allUserIds() {
  return db.prepare('SELECT id FROM users').all().map(r => r.id);
}

function setBotBanned(userId, val) {
  db.prepare('UPDATE users SET bot_banned = ? WHERE id = ?').run(val ? 1 : 0, userId);
}

function isBotBanned(userId) {
  const row = db.prepare('SELECT bot_banned FROM users WHERE id = ?').get(userId);
  return !!(row && row.bot_banned);
}

function removeUserData(userId) {
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  db.prepare('DELETE FROM gbans WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM approved_users WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM warnings WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM verifications WHERE user_id = ?').run(userId);
}

// ---------- chats ----------
function ensureChat(chatId, title) {
  db.prepare(`INSERT INTO chats (id, title) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET title=excluded.title`)
    .run(chatId, title || '');
}
function getChatRow(chatId) {
  return db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId);
}
function setForceJoin(chatId, target, enabled) {
  ensureChat(chatId);
  db.prepare('UPDATE chats SET force_join_target = ?, force_join_enabled = ? WHERE id = ?')
    .run(target, enabled ? 1 : 0, chatId);
}
function setForceJoinAlertTime(chatId, ts) {
  db.prepare('UPDATE chats SET force_join_last_alert = ? WHERE id = ?').run(ts, chatId);
}
function setLinksMode(chatId, mode) {
  ensureChat(chatId);
  db.prepare('UPDATE chats SET links_mode = ? WHERE id = ?').run(mode, chatId);
}
function setLocked(chatId, val) {
  ensureChat(chatId);
  db.prepare('UPDATE chats SET locked = ? WHERE id = ?').run(val ? 1 : 0, chatId);
}
function setMaxWarns(chatId, n) {
  ensureChat(chatId);
  db.prepare('UPDATE chats SET max_warns = ? WHERE id = ?').run(n, chatId);
}
function setWelcomeText(chatId, text) {
  ensureChat(chatId);
  db.prepare('UPDATE chats SET welcome_text = ? WHERE id = ?').run(text, chatId);
}
function setAntiflood(chatId, n) {
  ensureChat(chatId);
  db.prepare('UPDATE chats SET antiflood_limit = ? WHERE id = ?').run(n, chatId);
}

// ---------- gbans ----------
function addGban(userId, reason, byId) {
  db.prepare(`INSERT INTO gbans (user_id, reason, by_id, at) VALUES (?, ?, ?, ?)
              ON CONFLICT(user_id) DO UPDATE SET reason=excluded.reason`)
    .run(userId, reason || '', byId, Math.floor(Date.now() / 1000));
}
function removeGban(userId) {
  db.prepare('DELETE FROM gbans WHERE user_id = ?').run(userId);
}
function isGbanned(userId) {
  return !!db.prepare('SELECT 1 FROM gbans WHERE user_id = ?').get(userId);
}

// ---------- approved users (exempt from filters/restrictions in a chat) ----------
function approveUser(chatId, userId) {
  db.prepare(`INSERT INTO approved_users (chat_id, user_id) VALUES (?, ?)
              ON CONFLICT(chat_id, user_id) DO NOTHING`).run(chatId, userId);
}
function unapproveUser(chatId, userId) {
  db.prepare('DELETE FROM approved_users WHERE chat_id = ? AND user_id = ?').run(chatId, userId);
}
function isApproved(chatId, userId) {
  return !!db.prepare('SELECT 1 FROM approved_users WHERE chat_id = ? AND user_id = ?').get(chatId, userId);
}

// ---------- warnings ----------
function incrementWarn(chatId, userId) {
  db.prepare(`INSERT INTO warnings (chat_id, user_id, count) VALUES (?, ?, 1)
              ON CONFLICT(chat_id, user_id) DO UPDATE SET count = count + 1`).run(chatId, userId);
  return db.prepare('SELECT count FROM warnings WHERE chat_id = ? AND user_id = ?').get(chatId, userId).count;
}
function resetWarn(chatId, userId) {
  db.prepare('DELETE FROM warnings WHERE chat_id = ? AND user_id = ?').run(chatId, userId);
}
function getWarnCount(chatId, userId) {
  const row = db.prepare('SELECT count FROM warnings WHERE chat_id = ? AND user_id = ?').get(chatId, userId);
  return row ? row.count : 0;
}

// ---------- filters (Rose-style auto-reply) ----------
function addFilter(chatId, keyword, type, text, fileId) {
  db.prepare(`INSERT INTO filters (chat_id, keyword, type, text, file_id) VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(chat_id, keyword) DO UPDATE SET type=excluded.type, text=excluded.text, file_id=excluded.file_id`)
    .run(chatId, keyword.toLowerCase(), type, text || null, fileId || null);
}
function removeFilter(chatId, keyword) {
  const info = db.prepare('DELETE FROM filters WHERE chat_id = ? AND keyword = ?').run(chatId, keyword.toLowerCase());
  return info.changes > 0;
}
function getFilter(chatId, keyword) {
  return db.prepare('SELECT * FROM filters WHERE chat_id = ? AND keyword = ?').get(chatId, keyword.toLowerCase());
}
function listFilters(chatId) {
  return db.prepare('SELECT keyword FROM filters WHERE chat_id = ? ORDER BY keyword').all(chatId).map(r => r.keyword);
}

// ---------- verification (new-member captcha) ----------
function createVerification(chatId, userId, code) {
  db.prepare(`INSERT INTO verifications (chat_id, user_id, code, verified, created_at) VALUES (?, ?, ?, 0, ?)
              ON CONFLICT(chat_id, user_id) DO UPDATE SET code=excluded.code, verified=0, created_at=excluded.created_at`)
    .run(chatId, userId, code, Math.floor(Date.now() / 1000));
}
function getLatestPendingVerification(userId) {
  return db.prepare(`SELECT * FROM verifications WHERE user_id = ? AND verified = 0 ORDER BY created_at DESC LIMIT 1`).get(userId);
}
function markVerified(chatId, userId) {
  db.prepare('UPDATE verifications SET verified = 1 WHERE chat_id = ? AND user_id = ?').run(chatId, userId);
}

// ---------- resolved entities cache (for links filter) ----------
function cacheEntityType(username, type) {
  const clean = username.replace('@', '').toLowerCase();
  db.prepare(`INSERT INTO resolved_entities (username, type, checked_at) VALUES (?, ?, ?)
              ON CONFLICT(username) DO UPDATE SET type=excluded.type, checked_at=excluded.checked_at`)
    .run(clean, type, Math.floor(Date.now() / 1000));
}
function getCachedEntity(username, maxAgeSec = 86400) {
  const clean = username.replace('@', '').toLowerCase();
  const row = db.prepare('SELECT * FROM resolved_entities WHERE username = ?').get(clean);
  if (!row) return null;
  if (Math.floor(Date.now() / 1000) - row.checked_at > maxAgeSec) return null;
  return row.type;
}

// ---------- clones (active, approved + launched) ----------
function addClone(token, ownerId, botUsername, name) {
  db.prepare(`INSERT INTO clones (token, owner_id, bot_username, name, created_at, active)
              VALUES (?, ?, ?, ?, ?, 1)`)
    .run(token, ownerId, botUsername, name, Math.floor(Date.now() / 1000));
}
function removeClone(token) {
  db.prepare('UPDATE clones SET active = 0 WHERE token = ?').run(token);
}
function allClones() {
  return db.prepare('SELECT * FROM clones WHERE active = 1').all();
}
function getClone(token) {
  return db.prepare('SELECT * FROM clones WHERE token = ?').get(token);
}

// ---------- clone requests (pending master approval) ----------
function addCloneRequest(token, ownerId, botUsername, name, requestedBy) {
  const info = db.prepare(`INSERT INTO clone_requests (token, owner_id, bot_username, name, requested_by, status, created_at)
              VALUES (?, ?, ?, ?, ?, 'pending', ?)`)
    .run(token, ownerId, botUsername, name, requestedBy, Math.floor(Date.now() / 1000));
  return info.lastInsertRowid;
}
function getCloneRequest(id) {
  return db.prepare('SELECT * FROM clone_requests WHERE id = ?').get(id);
}
function setCloneRequestStatus(id, status) {
  db.prepare('UPDATE clone_requests SET status = ? WHERE id = ?').run(status, id);
}

// ---------- bot_chats (which groups each bot token is active in) ----------
function upsertBotChat(token, chatId, title) {
  db.prepare(`INSERT INTO bot_chats (token, chat_id, title) VALUES (?, ?, ?)
              ON CONFLICT(token, chat_id) DO UPDATE SET title=excluded.title`).run(token, chatId, title || '');
}
function removeBotChat(token, chatId) {
  db.prepare('DELETE FROM bot_chats WHERE token = ? AND chat_id = ?').run(token, chatId);
}
function getChatsForToken(token) {
  return db.prepare('SELECT chat_id, title FROM bot_chats WHERE token = ?').all(token);
}
function getAllBotChats() {
  return db.prepare('SELECT token, chat_id, title FROM bot_chats').all();
}

// ---------- stats ----------
function bumpMsgStat() {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`INSERT INTO msg_stats (date, count) VALUES (?, 1)
              ON CONFLICT(date) DO UPDATE SET count = count + 1`).run(today);
}
function bumpBroadcastStat(n) {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`INSERT INTO broadcast_log (date, sent_count) VALUES (?, ?)
              ON CONFLICT(date) DO UPDATE SET sent_count = sent_count + excluded.sent_count`).run(today, n);
}
function getTodayStats() {
  const today = new Date().toISOString().slice(0, 10);
  const msgs = db.prepare('SELECT count FROM msg_stats WHERE date = ?').get(today);
  const bdc = db.prepare('SELECT sent_count FROM broadcast_log WHERE date = ?').get(today);
  const totalUsers = db.prepare('SELECT COUNT(*) c FROM users').get().c;
  const totalChats = db.prepare('SELECT COUNT(*) c FROM chats').get().c;
  const totalClones = db.prepare('SELECT COUNT(*) c FROM clones WHERE active = 1').get().c;
  return {
    msgsToday: msgs ? msgs.count : 0,
    broadcastsToday: bdc ? bdc.sent_count : 0,
    totalUsers,
    totalChats,
    totalClones
  };
}

function addMember(chatId, userId) {
  db.prepare('INSERT OR IGNORE INTO members VALUES (?, ?)').run(chatId, userId);
}
function chatMembers(chatId) {
  return db.prepare('SELECT u.id, u.first_name FROM members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = ?').all(chatId);
}

module.exports = {
  raw: db, addMember, chatMembers,
  upsertUser, findUserByUsername, getUserById, allUserIds, setBotBanned, isBotBanned, removeUserData,
  ensureChat, getChatRow, setForceJoin, setForceJoinAlertTime, setLinksMode, setLocked,
  setMaxWarns, setWelcomeText, setAntiflood,
  addGban, removeGban, isGbanned,
  approveUser, unapproveUser, isApproved,
  incrementWarn, resetWarn, getWarnCount,
  addFilter, removeFilter, getFilter, listFilters,
  createVerification, getLatestPendingVerification, markVerified,
  cacheEntityType, getCachedEntity,
  addClone, removeClone, allClones, getClone,
  addCloneRequest, getCloneRequest, setCloneRequestStatus,
  upsertBotChat, removeBotChat, getChatsForToken, getAllBotChats,
  bumpMsgStat, bumpBroadcastStat, getTodayStats
};
