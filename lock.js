const db = require('./database');
const { isAdmin } = require('./permissions');
const { e } = require('./emoji.js');
const { UNMUTED_PERMS } = require('./moderation');

const LOCKED_PERMS = Object.fromEntries(Object.keys(UNMUTED_PERMS).map(k => [k, false]));

function register(bot) {
  const commands = {};

  commands.lockall = async (ctx) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    try {
      await ctx.telegram.setChatPermissions(ctx.chat.id, LOCKED_PERMS);
      db.setLocked(ctx.chat.id, true);
      await ctx.reply(`${e('🔒')} Group locked — only admins can send messages now.`, { parse_mode: 'HTML' });
    } catch (err) {
      await ctx.reply(`${e('❌')} ${err.description || err.message}`, { parse_mode: 'HTML' });
    }
  };

  commands.unlockall = async (ctx) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    try {
      await ctx.telegram.setChatPermissions(ctx.chat.id, UNMUTED_PERMS);
      db.setLocked(ctx.chat.id, false);
      await ctx.reply(`${e('🔓')} Group unlocked — everyone can send messages again.`, { parse_mode: 'HTML' });
    } catch (err) {
      await ctx.reply(`${e('❌')} ${err.description || err.message}`, { parse_mode: 'HTML' });
    }
  };

  return commands;
}

module.exports = { register };
