const db = require('./database');
const { e, buildButton } = require('./emoji.js');

const ALERT_COOLDOWN_SEC = 3600; // don't spam admins more than once an hour

async function isChatOwner(ctx) {
  if (!ctx.chat || ctx.chat.type === 'private') return false;
  try {
    const member = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id);
    return member.status === 'creator';
  } catch {
    return false;
  }
}

function register(bot) {
  const commands = {};

  commands.forcejoin = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isChatOwner(ctx))) {
      return ctx.reply(`${e('🚫')} This command is for the group owner only.`, { parse_mode: 'HTML' });
    }
    const target = (args || '').trim();
    if (!target) {
      return ctx.reply(`${e('⚠️')} Usage: <code>/forcejoin @channelusername</code> or <code>/forcejoin off</code>`, { parse_mode: 'HTML' });
    }
    if (target.toLowerCase() === 'off') {
      db.setForceJoin(ctx.chat.id, null, false);
      return ctx.reply(`${e('✅')} Force-join has been turned off.`, { parse_mode: 'HTML' });
    }

    let identifier = target;
    const tMatch = target.match(/t\.me\/(\w+)/i);
    if (tMatch) identifier = '@' + tMatch[1];
    if (!identifier.startsWith('@')) identifier = '@' + identifier;

    let chat;
    try {
      chat = await ctx.telegram.getChat(identifier);
    } catch {
      return ctx.reply(
        `${e('❌')} Could not find that channel/group. Make sure the username is correct and public.`,
        { parse_mode: 'HTML' }
      );
    }

    // Confirm the bot can actually check memberships there before enabling,
    // otherwise force-join would silently block everyone later.
    try {
      const me = await ctx.telegram.getMe();
      const botMember = await ctx.telegram.getChatMember(identifier, me.id);
      if (!['administrator', 'creator'].includes(botMember.status)) {
        throw new Error('not admin');
      }
    } catch {
      return ctx.reply(
        `${e('⚠️')} <b>Action needed</b>\nI need to be an <b>admin</b> in <b>${chat.title}</b> to check who has joined. ` +
        `Please add and promote me there, then run <code>/forcejoin ${identifier}</code> again.`,
        { parse_mode: 'HTML' }
      );
    }

    db.setForceJoin(ctx.chat.id, identifier, true);
    await ctx.reply(`${e('✅')} Force-join enabled: <b>${chat.title}</b>`, { parse_mode: 'HTML' });
  };

  // Middleware: block non-members from sending messages in groups that have force-join enabled.
  bot.use(async (ctx, next) => {
    if (!ctx.chat || ctx.chat.type === 'private' || !ctx.message) return next();
    const row = db.getChatRow(ctx.chat.id);
    if (!row || !row.force_join_enabled || !row.force_join_target) return next();
    if (db.isApproved(ctx.chat.id, ctx.from.id)) return next();

    try {
      const member = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id);
      if (['administrator', 'creator'].includes(member.status)) return next();
    } catch { /* ignore, continue to the force-join check */ }

    let status;
    try {
      status = await ctx.telegram.getChatMember(row.force_join_target, ctx.from.id);
    } catch (err) {
      // We can't check membership (bot likely lost admin rights in the target
      // chat). Fail OPEN so the group doesn't get stuck blocking everyone,
      // and nudge the owner at most once per hour instead of on every message.
      const now = Math.floor(Date.now() / 1000);
      if (now - (row.force_join_last_alert || 0) > ALERT_COOLDOWN_SEC) {
        db.setForceJoinAlertTime(ctx.chat.id, now);
        try {
          await ctx.reply(
            `${e('⚠️')} Force-join is enabled but I can no longer check membership in <b>${row.force_join_target}</b>. ` +
            `Please make sure I'm still an admin there, or the group owner can run <code>/forcejoin off</code>.`,
            { parse_mode: 'HTML' }
          );
        } catch { /* ignore */ }
      }
      return next();
    }

    if (['member', 'administrator', 'creator'].includes(status.status)) return next();

    try { await ctx.deleteMessage(); } catch { /* ignore */ }
    const link = row.force_join_target.startsWith('@')
      ? `https://t.me/${row.force_join_target.slice(1)}`
      : row.force_join_target;

    await ctx.reply(
      `${e('🔗')} <b>Join required</b>\nPlease join the channel/group below before sending messages here.`,
      {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[buildButton('🔗', 'Join', { url: link })]] }
      }
    );
    // do not call next() — message already removed and user informed
  });

  return commands;
}

module.exports = { register };
