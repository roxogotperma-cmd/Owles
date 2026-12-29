const { e, buildButton } = require('./emoji.js');
const { htmlEscape } = require('./parse');
const { handleAppealDeepLink } = require('./appeal');
const { handleVerifyDeepLink } = require('./welcome');

function register(bot) {
  const commands = {};

  commands.start = async (ctx, args) => {
    if (ctx.chat.type !== 'private') return;

    const payload = (args || '').trim();
    if (payload.startsWith('appeal_')) {
      const handled = await handleAppealDeepLink(ctx, payload);
      if (handled) return;
    }
    if (payload.startsWith('verify_')) {
      const chatId = Number(payload.slice('verify_'.length));
      if (!Number.isNaN(chatId)) {
        const handled = await handleVerifyDeepLink(ctx, chatId);
        if (handled) return;
      }
    }
  };

  commands.create = async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    await ctx.reply(
      `${e('👋')} Hello ${htmlEscape(ctx.from.first_name)}!\n${e('🛡️')} I'm a Group Manager bot — moderation, force-join, link filtering, and more.`,
      {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [buildButton('🤖', 'Create Your Own Group Manager Bot', { callback_data: 'clone:create' })]
          ]
        }
      }
    );
  };

  return commands;
}

module.exports = { register };
