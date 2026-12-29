// Channel-only DB backup. Must NOT require ./database at top level:
// restore has to finish before the SQLite file is opened.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const config = require('./config');

let running = Promise.resolve();

function backupNow(telegram) {
  running = running.catch(() => {}).then(async () => {
    if (!config.BACKUP_CHANNEL_ID) throw new Error('BACKUP_CHANNEL_ID not set');
    const db = require('./database');
    const gz = zlib.gzipSync(db.raw.serialize()); // consistent snapshot, includes WAL data
    const msg = await telegram.sendDocument(config.BACKUP_CHANNEL_ID,
      { source: gz, filename: 'database.gzp' },
      { caption: `DB backup ${new Date().toISOString()}` });
    await telegram.pinChatMessage(config.BACKUP_CHANNEL_ID, msg.message_id, { disable_notification: true });
  });
  return running;
}

// Throws on a real failure, so an empty DB never replaces a good backup.
async function restoreOnBoot(telegram) {
  if (!config.BACKUP_CHANNEL_ID) return console.warn('[restore] no BACKUP_CHANNEL_ID');
  const pinned = (await telegram.getChat(config.BACKUP_CHANNEL_ID)).pinned_message;
  if (!pinned?.document) return console.log('[restore] no pinned backup, starting fresh');
  const link = await telegram.getFileLink(pinned.document.file_id);
  const res = await fetch(link.href);
  if (!res.ok) throw new Error(`download failed ${res.status}`);
  const data = zlib.gunzipSync(Buffer.from(await res.arrayBuffer()));
  const file = path.resolve(config.DB_PATH);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const s of ['-wal', '-shm']) fs.rmSync(file + s, { force: true });
  fs.writeFileSync(file, data);
  console.log('[restore] done');
}

function startBackupLoop(telegram) {
  setInterval(() => backupNow(telegram).catch((e) => console.error('[backup]', e.message)), config.BACKUP_INTERVAL_MS);
}

module.exports = { backupNow, restoreOnBoot, startBackupLoop };
