const db = require('./database');
const { e } = require('./emoji.js');
const { resolveTarget } = require('./resolveTarget');

function register(bot) {
  const commands = {};

  commands.id = async (ctx, args) => {
    const arg = (args || '').trim();
    const replied = ctx.message.reply_to_message;

    if (!arg) {
      let text = `${e('🆔')} Your ID: <code>${ctx.from.id}</code>`;
      if (ctx.chat.type !== 'private') text += `\n${e('👥')} Chat ID: <code>${ctx.chat.id}</code>`;
      if (replied) {
        const ru = replied.from;
        text += `\n${e('👤')} Replied user: ${ru.first_name || '-'}\n${e('🆔')} Replied user ID: <code>${ru.id}</code>`;
      }
      return ctx.reply(text, { parse_mode: 'HTML' });
    }

    const { target } = await resolveTarget(ctx, arg);

    if (!target) {
      return ctx.reply(`${e('⚠️')} Could not find that user's ID (check the username).`, { parse_mode: 'HTML' });
    }

    return ctx.reply(
      `${e('🆔')} ID: <code>${target.id}</code>\n${e('👤')} Name: ${target.first_name || '-'}\n${e('🔤')} Username: ${target.username ? '@' + target.username : '-'}`,
      { parse_mode: 'HTML' }
    );
  };

  return commands;
}

module.exports = { register };
