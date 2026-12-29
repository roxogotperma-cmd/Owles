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

  return commands;
}

module.exports = { register };
