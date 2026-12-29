const db = require('./database');
const { isAdmin } = require('./permissions');
const { e } = require('./emoji.js');
const { MUTED_PERMS } = require('./moderation');

// In-memory only (resets on restart, which is fine for a rolling flood counter).
// Keyed by chat_id -> { lastSenderId, count }
const floodState = new Map();

function mention(user) {
  const name = user.first_name || user.username || user.id;
  return `<a href="tg://user?id=${user.id}">${name}</a>`;
}

function register(bot) {
  const commands = {};

  commands.antiflood = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const arg = (args || '').trim().toLowerCase();
    if (arg === 'off' || arg === '0') {
      db.setAntiflood(ctx.chat.id, 0);
      return ctx.reply(`${e('✅')} Antiflood disabled.`, { parse_mode: 'HTML' });
    }
    const n = parseInt(arg, 10);
    if (!Number.isInteger(n) || n < 2) {
      return ctx.reply(`${e('⚠️')} Usage: <code>/antiflood 5</code> (max consecutive messages) or <code>/antiflood off</code>`, { parse_mode: 'HTML' });
    }
    db.setAntiflood(ctx.chat.id, n);
    await ctx.reply(`${e('✅')} Antiflood set — ${n}+ consecutive messages from one user will trigger a 1 hour mute.`, { parse_mode: 'HTML' });
  };

  bot.use(async (ctx, next) => {
    const msg = ctx.message;
    if (!ctx.chat || ctx.chat.type === 'private' || !msg || !ctx.from) return next();

    const row = db.getChatRow(ctx.chat.id);
    const limit = row ? row.antiflood_limit : 0;
    if (!limit) return next();

    if (db.isApproved(ctx.chat.id, ctx.from.id)) return next();
    try {
      const member = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id);
      if (['administrator', 'creator'].includes(member.status)) return next();
    } catch { /* ignore */ }

    const key = ctx.chat.id;
    const state = floodState.get(key) || { lastSenderId: null, count: 0 };
    if (state.lastSenderId === ctx.from.id) {
      state.count += 1;
    } else {
      state.lastSenderId = ctx.from.id;
      state.count = 1;
    }
    floodState.set(key, state);

    if (state.count >= limit) {
      state.count = 0;
      floodState.set(key, state);
      try {
        await ctx.telegram.restrictChatMember(ctx.chat.id, ctx.from.id, {
          permissions: MUTED_PERMS,
          until_date: Math.floor(Date.now() / 1000) + 3600
        });
        await ctx.reply(
          `${e('🔇')} ${mention(ctx.from)} has been muted for 1 hour for flooding (${limit}+ messages in a row).`,
          { parse_mode: 'HTML' }
        );
      } catch { /* bot may not have restrict permission, ignore */ }
    }

    return next();
  });

  return commands;
}

module.exports = { register };
