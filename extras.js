const db = require('./database');
const config = require('./config');
const mtproto = require('./mtproto');
const { isAdmin } = require('./permissions');
const { backupNow } = require('./backup');
const { htmlEscape } = require('./parse');

const HTML = { parse_mode: 'HTML' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendBatches(ctx, members, note) {
  const size = Math.min(Math.max(Number(process.env.MENTION_BATCH) || 100, 1), 100);
  for (let i = 0; i < members.length; i += size) {
    const tags = members.slice(i, i + size)
      .map((m) => `<a href="tg://user?id=${m.id}">${htmlEscape((m.first_name || 'member').slice(0, 15))}</a>`).join(' ');
    const body = `${i === 0 && note ? `<blockquote>${htmlEscape(note.slice(0, 500))}</blockquote>\n` : ''}${tags}`;
    try { await ctx.reply(body, HTML); }
    catch (err) {
      const wait = err.parameters?.retry_after;
      if (!wait) throw err;
      await sleep(wait * 1000); await ctx.reply(body, HTML);
    }
    await sleep(3000);
  }
}

function register(bot) {
  const commands = {};

  commands.mention = async (ctx, args) => {
    if (ctx.chat.type === 'private' || !(await isAdmin(ctx))) return;
    const note = (args || '').replace(/^all\b/i, '').trim();
    let members = null;
    try { members = await mtproto.allMembers(ctx.telegram.token, ctx.chat.id); }
    catch (e) { console.error('[mention]', e.message); }
    if (!members) {
      members = db.chatMembers(ctx.chat.id);
      await ctx.reply('<code>Full member list unavailable, tagging only members seen by the bot.</code>', HTML);
    }
    // not awaited: a long loop must not block polling
    sendBatches(ctx, members, note).catch((e) => console.error('[mention]', e.message));
  };

  // reply to a message with /purge: deletes from there up to the command
  commands.purge = async (ctx) => {
    if (ctx.chat.type === 'private' || !(await isAdmin(ctx))) return;
    const from = ctx.message.reply_to_message?.message_id;
    if (!from) return ctx.reply('<code>Reply to the first message you want purged.</code>', HTML);
    const ids = [];
    for (let id = from; id <= ctx.message.message_id; id++) ids.push(id);
    for (let i = 0; i < ids.length; i += 100) {
      await ctx.telegram.callApi('deleteMessages', { chat_id: ctx.chat.id, message_ids: ids.slice(i, i + 100) })
        .catch((e) => console.error('[purge]', e.description || e.message));
    }
  };

  commands.backupnow = async (ctx) => {
    if (!config.isMaster(ctx.from.id)) return ctx.reply('<code>Owner only.</code>', HTML);
    try {
      // the main bot is the channel admin, even when asked through a clone
      const { Telegram } = require('telegraf');
      await backupNow(new Telegram(config.BOT_TOKEN));
      await ctx.reply('<blockquote>✅ Database backup sent and pinned.</blockquote>', HTML);
    } catch (e) {
      await ctx.reply(`<blockquote>❌ Backup failed: ${htmlEscape(e.description || e.message)}</blockquote>`, HTML);
    }
  };

  commands.aitest = async (ctx) => {
    if (!config.isMaster(ctx.from.id)) return ctx.reply('<code>Owner only.</code>', HTML);
    const errors = [];
    const out = await require('./ai').extract('buyer @alice, seller @bobby, $5 for a logo, 1h, none', errors);
    const result = `${Object.keys(out).length ? '✅ AI works' : '❌ AI failed'}\n${errors.join('\n')}`;
    await ctx.reply(`<blockquote>${htmlEscape(result)}</blockquote>`, HTML);
  };

  return commands;
}

module.exports = { register };
