const db = require('./database');
const { e, buildButton } = require('./emoji.js');
const { isOwner } = require('./permissions');

/**
 * terminateCloneFn: async (token) => void — provided by index.js, stops the
 * running Telegraf instance for that token. Only registered on the main bot.
 */
function register(bot, terminateCloneFn) {
  const commands = {};

  function listKeyboard() {
    const clones = db.allClones();
    if (!clones.length) return null;
    return clones.map((c) => [{ text: `${c.name} (@${c.bot_username})`, callback_data: `cloneinfo:${c.token}` }]);
  }

  commands.mybots = async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    if (!isOwner(ctx)) return ctx.reply(`${e('🚫')} Owner only.`, { parse_mode: 'HTML' });
    const kb = listKeyboard();
    if (!kb) return ctx.reply(`${e('🤖')} No clone bots are running right now.`, { parse_mode: 'HTML' });
    await ctx.reply(`${e('🤖')} <b>Your Bots</b>\nTap one to view details or terminate it.`, {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: kb }
    });
  };

  bot.action(/^cloneinfo:(.+)$/, async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    const token = ctx.match[1];
    const clone = db.getClone(token);
    if (!clone) return ctx.answerCbQuery('Not found', { show_alert: true });
    await ctx.answerCbQuery();
    const created = new Date(clone.created_at * 1000).toISOString().slice(0, 10);
    await ctx.editMessageText(
      `${e('🤖')} <b>${clone.name}</b>\n${e('🔤')} @${clone.bot_username}\n${e('👤')} Owner ID: <code>${clone.owner_id}</code>\n${e('📅')} Created: ${created}`,
      {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [buildButton('🚫', 'Terminate', { callback_data: `clonekill:${token}` })],
            [buildButton('⬅️', 'Back', { callback_data: 'mybots:back' })]
          ]
        }
      }
    );
  });

  bot.action('mybots:back', async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    await ctx.answerCbQuery();
    const kb = listKeyboard();
    if (!kb) return ctx.editMessageText(`${e('🤖')} No clone bots are running right now.`, { parse_mode: 'HTML' });
    await ctx.editMessageText(`${e('🤖')} <b>Your Bots</b>\nTap one to view details or terminate it.`, {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: kb }
    });
  });

  bot.action(/^clonekill:(.+)$/, async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    const token = ctx.match[1];
    const clone = db.getClone(token);
    if (!clone) return ctx.answerCbQuery('Not found', { show_alert: true });
    try {
      await terminateCloneFn(token);
    } catch { /* ignore stop errors */ }
    db.removeClone(token);
    await ctx.answerCbQuery('Terminated');
    await ctx.editMessageText(`${e('✅')} @${clone.bot_username} has been terminated.`, { parse_mode: 'HTML' });
  });

  return commands;
}

module.exports = { register };
