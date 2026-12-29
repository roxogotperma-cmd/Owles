const { e } = require('./emoji.js');
const { htmlEscape } = require('./parse');
const stateMachine = require('./stateMachine');

// Call this from the /start handler when payload looks like appeal_<type>_<chatId>_<userId>
async function handleAppealDeepLink(ctx, payload) {
  const m = payload.match(/^appeal_(ban|mute)_(-?\d+)_(\d+)$/);
  if (!m) return false;
  const [, type, chatId, targetId] = m;

  if (String(ctx.from.id) !== String(targetId)) {
    await ctx.reply(`${e('🚫')} This appeal link isn't for you.`, { parse_mode: 'HTML' });
    return true;
  }

  await ctx.reply(
    `${e('📨')} <b>Appeal</b>\nWrite your message below and it will be sent to the group admins.`,
    { parse_mode: 'HTML' }
  );

  stateMachine.setState(ctx.from.id, async (ctx2, text) => {
    stateMachine.clearState(ctx2.from.id);
    try {
      await ctx2.telegram.sendMessage(
        chatId,
        `${e('📨')} <b>New Appeal</b> (${type})\n${e('👤')} From: ${htmlEscape(ctx2.from.first_name)} (<code>${ctx2.from.id}</code>)\n${e('📝')} ${htmlEscape(text)}`,
        { parse_mode: 'HTML' }
      );
      await ctx2.reply(`${e('✅')} Your appeal has been sent. Admins will review it shortly.`, { parse_mode: 'HTML' });
    } catch {
      await ctx2.reply(`${e('❌')} Couldn't send the appeal, please try again later.`, { parse_mode: 'HTML' });
    }
  });

  return true;
}

module.exports = { handleAppealDeepLink };
