const express = require('express');
const config = require('./config');
const { backupNow, restoreOnBoot, startBackupLoop } = require('./backup');
let db, createBotInstance; // loaded after restore

const registry = {}; // token -> running Telegraf bot instance (main + every clone)
const getRegistry = () => registry;

async function launchClone(token, ownerId) {
  if (registry[token]) return;
  const bot = createBotInstance(token, ownerId, {
    launchCloneFn: launchClone,
    terminateCloneFn: stopClone,
    getRegistry,
    isMainBot: false
  });
  const me = await bot.telegram.getMe();
  registry[token] = bot;
  bot.launch().catch((e) => { console.error('[clone]', e.message); delete registry[token]; });
  console.log(`[clone] launched @${me.username} for owner ${ownerId}`);
  return me.username;
}

async function stopClone(token) {
  const bot = registry[token];
  if (!bot) return;
  try { bot.stop('terminated'); } catch { /* ignore */ }
  delete registry[token];
  console.log(`[clone] terminated token ending in ...${token.slice(-6)}`);
}

(async () => {
  if (!config.BOT_TOKEN) {
    console.error('BOT_TOKEN missing in environment. Set it and redeploy.');
    process.exit(1);
  }

  // --- tiny express server so Render's health check sees an open port ---
  const app = express();
  app.get('/', (req, res) => res.send('Bot is running.'));
  app.listen(config.PORT, () => console.log(`[http] listening on ${config.PORT}`));

  // --- restore DB from last channel backup before anything else touches it ---
  const { Telegraf } = require('telegraf');
  const bootTelegram = new Telegraf(config.BOT_TOKEN).telegram;
  try { await restoreOnBoot(bootTelegram); }
  catch (e) { console.error('[restore] failed, stopping so the backup stays safe:', e.message); process.exit(1); }
  db = require('./database');
  ({ createBotInstance } = require('./botFactory'));

  // --- start main bot ---
  const mainBot = createBotInstance(config.BOT_TOKEN, config.OWNER_ID, {
    launchCloneFn: launchClone,
    terminateCloneFn: stopClone,
    getRegistry,
    isMainBot: true
  });
  registry[config.BOT_TOKEN] = mainBot;
  mainBot.launch().catch((e) => { console.error('[main]', e.message); process.exit(1); });
  console.log('[main] bot launched');

  // --- relaunch any previously-approved clone bots ---
  for (const row of db.allClones()) {
    try {
      await launchClone(row.token, row.owner_id);
    } catch (err) {
      console.error(`[clone] failed to relaunch ${row.bot_username}:`, err.message);
    }
  }

  // --- periodic backup ---
  startBackupLoop(mainBot.telegram);

  process.once('SIGINT', async () => {
    await backupNow(mainBot.telegram).catch((e) => console.error('[backup]', e.message));
    mainBot.stop('SIGINT');
    process.exit(0);
  });
  process.once('SIGTERM', async () => {
    await backupNow(mainBot.telegram).catch((e) => console.error('[backup]', e.message));
    mainBot.stop('SIGTERM');
    process.exit(0);
  });
})();
