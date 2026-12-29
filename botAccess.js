const db = require('./database');
const { e } = require('./emoji.js');
const { isOwner } = require('./permissions');
const { resolveTarget } = require('./resolveTarget');

// NOTE: group-level /ban (moderation.js) is different from this.
// These two commands control whether someone can use THIS BOT at all
// (works in the bot's DM / any chat it's in), not whether they're in a group.

function register(bot) {
  const commands = {};

  commands.botban = async (ctx, args) => {
    if (!isOwner(ctx)) return ctx.reply(`${e('🚫')} Owner only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error || !target) return ctx.reply(`${e('⚠️')} Provide a user ID or @username.`, { parse_mode: 'HTML' });
    db.setBotBanned(target.id, true);
    await ctx.reply(`${e('🚫')} User <code>${target.id}</code> can no longer use this bot.`, { parse_mode: 'HTML' });
  };

  commands.botunban = async (ctx, args) => {
    if (!isOwner(ctx)) return ctx.reply(`${e('🚫')} Owner only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error || !target) return ctx.reply(`${e('⚠️')} Provide a user ID or @username.`, { parse_mode: 'HTML' });
    db.setBotBanned(target.id, false);
    await ctx.reply(`${e('✅')} User <code>${target.id}</code> can use this bot again.`, { parse_mode: 'HTML' });
  };

  commands.remove = async (ctx, args) => {
    if (!isOwner(ctx)) return ctx.reply(`${e('🚫')} Owner only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error || !target) return ctx.reply(`${e('⚠️')} Provide a user ID or @username.`, { parse_mode: 'HTML' });
    db.removeUserData(target.id);
    await ctx.reply(`${e('🗑️')} All data for user <code>${target.id}</code> has been removed.`, { parse_mode: 'HTML' });
  };

  // Global gate: blocks bot-banned users everywhere this bot is used.
  bot.use(async (ctx, next) => {
    if (!ctx.from) return next();
    if (db.isBotBanned(ctx.from.id)) {
      if (ctx.chat && ctx.chat.type === 'private') {
        await ctx.reply(`${e('🚫')} <b>Banned Account</b>\nYou are not allowed to use this bot.`, { parse_mode: 'HTML' });
      }
      return; // swallow the update
    }
    return next();
  });

  return commands;
}

module.exports = { register };
