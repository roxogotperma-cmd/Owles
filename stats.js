const db = require('./database');
const { e } = require('./emoji.js');
const { isOwner, isAdmin } = require('./permissions');

function register(bot) {
  const commands = {};

  commands.stats = async (ctx) => {
    const allowed = isOwner(ctx) || (ctx.chat.type !== 'private' && (await isAdmin(ctx)));
    if (!allowed) return ctx.reply(`${e('🚫')} This command is for admins/owner only.`, { parse_mode: 'HTML' });

    const s = db.getTodayStats();
    await ctx.reply(
      `${e('📊')} <b>Bot Stats</b>\n` +
      `${e('👥')} Total Users: ${s.totalUsers}\n` +
      `${e('🏠')} Total Chats: ${s.totalChats}\n` +
      `${e('🤖')} Clone Bots: ${s.totalClones}\n` +
      `${e('💬')} Messages Today: ${s.msgsToday}\n` +
      `${e('📢')} Broadcasts Sent Today: ${s.broadcastsToday}`,
      { parse_mode: 'HTML' }
    );
  };

  return commands;
}

module.exports = { register };
