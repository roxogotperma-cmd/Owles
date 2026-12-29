const db = require('./database');
const { e } = require('./emoji.js');
const { isAdmin } = require('./permissions');
const { resolveUsernameType } = require('./client');

function register(bot) {
  const commands = {};

  commands.links = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const mode = (args || '').trim().toLowerCase();
    if (mode === 'off') {
      db.setLinksMode(ctx.chat.id, 'off');
      return ctx.reply(`${e('🚫')} Link filter is now ON — links and bot/channel/group mentions will be deleted instantly.`, { parse_mode: 'HTML' });
    }
    if (mode === 'on') {
      db.setLinksMode(ctx.chat.id, 'on');
      return ctx.reply(`${e('🔗')} Links are now allowed — nothing will be auto-deleted.`, { parse_mode: 'HTML' });
    }
    return ctx.reply(`${e('⚠️')} Usage: <code>/links on</code> or <code>/links off</code>`, { parse_mode: 'HTML' });
  };

  // Middleware: runs on every group text/caption message.
  bot.use(async (ctx, next) => {
    const msg = ctx.message || ctx.editedMessage;
    if (!ctx.chat || ctx.chat.type === 'private' || !msg) return next();

    const row = db.getChatRow(ctx.chat.id);
    const mode = row ? row.links_mode : 'on';
    if (mode !== 'off') return next(); // 'off' = filtering active, 'on' = links allowed

    const text = msg.text || msg.caption || '';
    if (!text) return next();

    if (db.isApproved(ctx.chat.id, ctx.from.id)) return next();

    try {
      const member = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id);
      if (['administrator', 'creator'].includes(member.status)) return next();
    } catch { /* ignore, proceed with filtering */ }

    const entities = msg.entities || msg.caption_entities || [];
    let shouldDelete = false;

    for (const ent of entities) {
      if (ent.type === 'url' || ent.type === 'text_link') {
        shouldDelete = true;
        break;
      }
      if (ent.type === 'mention') {
        const username = text.substr(ent.offset, ent.length);
        const type = await classifyUsername(ctx, username);
        if (type === 'bot' || type === 'channel' || type === 'group') {
          shouldDelete = true;
          break;
        }
      }
      // 'text_mention' = mention of a real user without a username -> always allowed, skip
    }

    if (shouldDelete) {
      try { await ctx.deleteMessage(); } catch { /* ignore */ }
      return; // stop here, don't call next()
    }
    return next();
  });

  return commands;
}

/**
 * Classifies a @username as 'user' | 'bot' | 'channel' | 'group'.
 * Primary method: Telegram Bot API's own getChat(), which works for any
 * public username without needing a separate userbot/session at all.
 * Falls back to the GramJS userbot (if configured) and finally a simple
 * name heuristic if both are unavailable.
 */
async function classifyUsername(ctx, username) {
  const cached = db.getCachedEntity(username);
  if (cached) return cached;

  const clean = username.replace('@', '');
  let type = null;

  try {
    const chat = await ctx.telegram.getChat('@' + clean);
    if (chat.type === 'channel') type = 'channel';
    else if (chat.type === 'supergroup' || chat.type === 'group') type = 'group';
    else if (chat.type === 'private') {
      // Could be a regular user OR a bot's own private chat - Bot API's
      // Chat object doesn't say which, so use the "ends in bot" convention.
      type = clean.toLowerCase().endsWith('bot') ? 'bot' : 'user';
    }
  } catch {
    // getChat failed (rate limited, or Telegram couldn't resolve it this way)
    try {
      type = await resolveUsernameType(clean); // GramJS fallback, if SESSION_STRING is set
    } catch {
      type = clean.toLowerCase().endsWith('bot') ? 'bot' : 'user'; // last-resort heuristic
    }
  }

  db.cacheEntityType(username, type);
  return type;
}

module.exports = { register };
