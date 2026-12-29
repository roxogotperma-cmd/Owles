const { e } = require('./emoji.js');
const { isAdmin } = require('./permissions');

/**
 * Handles plain links (t.me/c/123/45), public links (t.me/name/45),
 * AND forum/topic links which have 3 numbers (t.me/c/123/167/45) where
 * the LAST number is always the actual target message.
 */
function parseMessageLink(link) {
  const url = link.trim();

  let m = url.match(/t\.me\/c\/(\d+)\/(\d+)(?:\/(\d+))?/);
  if (m) {
    return { chatId: Number('-100' + m[1]), messageId: Number(m[3] || m[2]) };
  }

  m = url.match(/t\.me\/([A-Za-z0-9_]+)\/(\d+)(?:\/(\d+))?/);
  if (m) {
    return { chatId: '@' + m[1], messageId: Number(m[3] || m[2]) };
  }

  return null;
}

function register(bot) {
  const commands = {};

  commands.rep = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });

    const text = (args || '').trim();
    const firstSpace = text.indexOf(' ');
    if (firstSpace === -1) {
      return ctx.reply(`${e('⚠️')} Usage: <code>/rep (message link) text</code>`, { parse_mode: 'HTML' });
    }
    const link = text.slice(0, firstSpace);
    const replyText = text.slice(firstSpace + 1).trim();
    const parsed = parseMessageLink(link);
    if (!parsed || !replyText) {
      return ctx.reply(`${e('⚠️')} Usage: <code>/rep (message link) text</code>`, { parse_mode: 'HTML' });
    }

    try {
      await ctx.telegram.sendMessage(parsed.chatId, replyText, { reply_to_message_id: parsed.messageId });
      await ctx.reply(`${e('✅')} Sent.`, { parse_mode: 'HTML' });
    } catch (err) {
      await ctx.reply(
        `${e('❌')} Could not send the reply: ${err.description || err.message}\n` +
        `${e('⚠️')} Make sure I'm a member of that chat and the link/message still exists.`,
        { parse_mode: 'HTML' }
      );
    }
  };

  return commands;
}

module.exports = { register };
