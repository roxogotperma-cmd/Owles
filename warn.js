const db = require('./database');
const { isAdmin } = require('./permissions');
const { resolveTarget } = require('./resolveTarget');
const { htmlEscape } = require('./parse');
const { e } = require('./emoji.js');

function mention(target) {
  const name = htmlEscape(target.first_name || target.username || target.id);
  return `<a href="tg://user?id=${target.id}">${name}</a>`;
}

async function doWarn(ctx, args, { deleteTargetMsg }) {
  if (ctx.chat.type === 'private') return;
  if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });

  const { target, rest, error } = await resolveTarget(ctx, args);
  if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });

  if (deleteTargetMsg && ctx.message.reply_to_message) {
    try { await ctx.telegram.deleteMessage(ctx.chat.id, ctx.message.reply_to_message.message_id); } catch { /* ignore */ }
  }

  const chatRow = db.getChatRow(ctx.chat.id);
  const maxWarns = (chatRow && chatRow.max_warns) || 3;
  const count = db.incrementWarn(ctx.chat.id, target.id);
  const reason = (rest || '').trim();

  if (count >= maxWarns) {
    db.resetWarn(ctx.chat.id, target.id);
    try {
      await ctx.telegram.banChatMember(ctx.chat.id, target.id);
    } catch (err) {
      return ctx.reply(`${e('❌')} Reached max warnings but couldn't ban: ${err.description || err.message}`, { parse_mode: 'HTML' });
    }
    return ctx.reply(
      `${e('🚫')} <b>Banned</b>\n${mention(target)} reached ${maxWarns}/${maxWarns} warnings and has been banned.`,
      { parse_mode: 'HTML' }
    );
  }

  await ctx.reply(
    `${e('⚠️')} <b>Warning ${count}/${maxWarns}</b>\n${mention(target)}\n${e('📝')} Reason: ${reason ? htmlEscape(reason) : 'Not specified'}\n` +
    `${e('🔎')} ${maxWarns - count} warning(s) left before a ban.`,
    { parse_mode: 'HTML' }
  );
}

function register(bot) {
  const commands = {};

  commands.warn = (ctx, args) => doWarn(ctx, args, { deleteTargetMsg: false });
  commands.dwarn = (ctx, args) => doWarn(ctx, args, { deleteTargetMsg: true });

  commands.warncount = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const n = parseInt((args || '').trim(), 10);
    if (!Number.isInteger(n) || n < 1) {
      return ctx.reply(`${e('⚠️')} Usage: <code>/warncount 3</code> (number of warnings before a ban)`, { parse_mode: 'HTML' });
    }
    db.setMaxWarns(ctx.chat.id, n);
    await ctx.reply(`${e('✅')} Users will now be banned after <b>${n}</b> warning(s).`, { parse_mode: 'HTML' });
  };

  commands.resetwarn = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    db.resetWarn(ctx.chat.id, target.id);
    await ctx.reply(`${e('✅')} Warnings reset for ${mention(target)}.`, { parse_mode: 'HTML' });
  };

  return commands;
}

module.exports = { register };
