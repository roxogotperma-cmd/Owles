const db = require('./database');
const { isAdmin } = require('./permissions');
const { e } = require('./emoji.js');

const MEDIA_TYPES = ['photo', 'video', 'sticker', 'document', 'animation', 'voice', 'audio'];

function register(bot) {
  const commands = {};

  // /filter <keyword>  — must be used as a reply to the message you want saved.
  commands.filter = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });

    const keyword = (args || '').trim();
    if (!keyword) {
      return ctx.reply(`${e('⚠️')} Reply to the message you want saved with <code>/filter keyword</code>`, { parse_mode: 'HTML' });
    }
    const target = ctx.message.reply_to_message;
    if (!target) {
      return ctx.reply(`${e('⚠️')} Reply to the message you want the bot to send back, with <code>/filter keyword</code>`, { parse_mode: 'HTML' });
    }

    let type = 'text';
    let text = target.text || target.caption || '';
    let fileId = null;
    for (const t of MEDIA_TYPES) {
      if (target[t]) {
        type = t;
        fileId = t === 'photo' ? target.photo[target.photo.length - 1].file_id : target[t].file_id;
        break;
      }
    }

    db.addFilter(ctx.chat.id, keyword, type, text, fileId);
    await ctx.reply(`${e('✅')} Filter saved — I'll reply whenever someone sends "<b>${keyword}</b>".`, { parse_mode: 'HTML' });
  };

  commands.filters = async (ctx) => {
    if (ctx.chat.type === 'private') return;
    const list = db.listFilters(ctx.chat.id);
    if (!list.length) return ctx.reply(`${e('🔎')} No filters set in this chat yet.`, { parse_mode: 'HTML' });
    await ctx.reply(`${e('🔎')} <b>Filters in this chat:</b>\n${list.map((k) => `• ${k}`).join('\n')}`, { parse_mode: 'HTML' });
  };

  commands.stopfilter = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const keyword = (args || '').trim();
    if (!keyword) return ctx.reply(`${e('⚠️')} Usage: <code>/stopfilter keyword</code>`, { parse_mode: 'HTML' });
    const removed = db.removeFilter(ctx.chat.id, keyword);
    await ctx.reply(removed ? `${e('✅')} Filter removed.` : `${e('⚠️')} No filter with that keyword.`, { parse_mode: 'HTML' });
  };

  // Middleware: watch every group text message for a matching filter keyword.
  bot.use(async (ctx, next) => {
    const msg = ctx.message;
    if (!ctx.chat || ctx.chat.type === 'private' || !msg || !msg.text) return next();
    if (msg.text.startsWith('/') || msg.text.startsWith('.') || msg.text.startsWith('!')) return next();

    const low = msg.text.toLowerCase();
    const key = db.listFilters(ctx.chat.id).find((k) =>
      new RegExp(`(^|[^\\p{L}\\p{N}_])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u').test(low));
    const filter = key && db.getFilter(ctx.chat.id, key);
    if (!filter) return next();

    const to = { reply_parameters: { message_id: msg.message_id } };
    try {
      if (filter.type === 'text') {
        await ctx.reply(filter.text || '', to);
      } else if (filter.type === 'photo') {
        await ctx.replyWithPhoto(filter.file_id, { caption: filter.text || '', ...to });
      } else if (filter.type === 'video') {
        await ctx.replyWithVideo(filter.file_id, { caption: filter.text || '', ...to });
      } else if (filter.type === 'sticker') {
        await ctx.replyWithSticker(filter.file_id, to);
      } else if (filter.type === 'document') {
        await ctx.replyWithDocument(filter.file_id, { caption: filter.text || '', ...to });
      } else if (filter.type === 'animation') {
        await ctx.replyWithAnimation(filter.file_id, { caption: filter.text || '', ...to });
      } else if (filter.type === 'voice') {
        await ctx.replyWithVoice(filter.file_id, to);
      } else if (filter.type === 'audio') {
        await ctx.replyWithAudio(filter.file_id, { caption: filter.text || '', ...to });
      }
    } catch { /* ignore send failures */ }

    return next();
  });

  return commands;
}

module.exports = { register };
