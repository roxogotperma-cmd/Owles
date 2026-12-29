// MTProto login with the BOT TOKEN (needs only API_ID + API_HASH).
const config = require('./config');
const clients = {};

function getClient(token) {
  if (!config.API_ID || !config.API_HASH) return Promise.resolve(null);
  clients[token] ||= (async () => {
    const { TelegramClient } = require('telegram');
    const { StringSession } = require('telegram/sessions');
    const c = new TelegramClient(new StringSession(''), config.API_ID, config.API_HASH, { connectionRetries: 5 });
    await c.start({ botAuthToken: token });
    return c;
  })().catch((e) => { delete clients[token]; console.error('[mtproto]', e.message); return null; });
  return clients[token];
}

async function resolveUsername(token, username) {
  const c = await getClient(token);
  if (!c) return null;
  try {
    const u = await c.getEntity(username);
    if (u.className !== 'User') return null;
    return { id: Number(u.id), first_name: u.firstName || '', username: u.username };
  } catch { return null; }
}

async function allMembers(token, chatId) {
  const c = await getClient(token);
  if (!c) return null;
  const { Api } = require('telegram');
  const bigInt = require('big-integer');
  const s = String(chatId);
  const peer = s.startsWith('-100')
    ? new Api.InputPeerChannel({ channelId: bigInt(s.slice(4)), accessHash: bigInt(0) })
    : new Api.InputPeerChat({ chatId: bigInt(s.slice(1)) });
  const list = await c.getParticipants(peer, {});
  return list.filter((u) => !u.bot && !u.deleted).map((u) => ({ id: Number(u.id), first_name: u.firstName || 'member' }));
}

module.exports = { resolveUsername, allMembers };
