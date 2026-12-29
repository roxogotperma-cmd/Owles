const config = require('./config');

let clientPromise = null;

async function getUserbotClient() {
  if (!config.API_ID || !config.API_HASH || !config.SESSION_STRING) {
    return null; // not configured, caller falls back to heuristic
  }
  if (clientPromise) return clientPromise;

  clientPromise = (async () => {
    const { TelegramClient } = require('telegram');
    const { StringSession } = require('telegram/sessions');
    const session = new StringSession(config.SESSION_STRING);
    const client = new TelegramClient(session, config.API_ID, config.API_HASH, { connectionRetries: 5 });
    await client.connect();
    console.log('[userbot] connected');
    return client;
  })();

  return clientPromise;
}

/**
 * Returns 'user' | 'bot' | 'channel' | 'group' | 'unknown'
 */
async function resolveUsernameType(username) {
  const client = await getUserbotClient();
  if (!client) throw new Error('userbot not configured');
  const entity = await client.getEntity(username);
  const cls = entity.className;
  if (cls === 'User') return entity.bot ? 'bot' : 'user';
  if (cls === 'Channel') return entity.megagroup ? 'group' : 'channel';
  if (cls === 'Chat') return 'group';
  return 'unknown';
}

module.exports = { getUserbotClient, resolveUsernameType };
