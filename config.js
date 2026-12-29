require('dotenv').config();

module.exports = {
  BOT_TOKEN: process.env.BOT_TOKEN,
  OWNER_ID: String(process.env.OWNER_ID || ''),
  BACKUP_CHANNEL_ID: process.env.BACKUP_CHANNEL_ID,
  PORT: process.env.PORT || 10000,
  API_ID: process.env.API_ID ? parseInt(process.env.API_ID, 10) : null,
  API_HASH: process.env.API_HASH || null,
  SESSION_STRING: process.env.SESSION_STRING || '',
  DB_PATH: process.env.DB_PATH || './data/bot.sqlite',
  BACKUP_INTERVAL_MS: 30 * 60 * 1000 // 30 minutes
};
