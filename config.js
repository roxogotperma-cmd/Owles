require('dotenv').config();

// OWNER_ID may hold several IDs: 111,222,333
const ownerIds = String(process.env.OWNER_ID || '').split(/[\s,]+/).filter(Boolean);

module.exports = {
  BOT_TOKEN: process.env.BOT_TOKEN,
  OWNER_ID: ownerIds[0] || '',
  OWNER_IDS: ownerIds,
  isMaster: (id) => ownerIds.includes(String(id)),
  BACKUP_CHANNEL_ID: process.env.BACKUP_CHANNEL_ID,
  PORT: process.env.PORT || 10000,
  API_ID: process.env.API_ID ? parseInt(process.env.API_ID, 10) : null,
  API_HASH: process.env.API_HASH || null,
  SESSION_STRING: process.env.SESSION_STRING || '',
  DB_PATH: process.env.DB_PATH || './data/bot.sqlite',
  BACKUP_INTERVAL_MS: 30 * 60 * 1000 // 30 minutes
};
