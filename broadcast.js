const db = require('./database');
const config = require('./config');
const { e, buildButton } = require('./emoji.js');
const { isOwner } = require('./permissions');
const stateMachine = require('./stateMachine');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/**
 * token: this bot instance's own token (for the "own groups" scope).
 * getRegistry: () => { [token]: TelegrafBotInstance } — every bot currently
 * running (main + clones), provided by index.js. Needed so the master can
 * broadcast through every bot at once, not just this one.
 */
function register(bot, token, getRegistry) {
  const commands = {};

  commands.bdc = async (ctx) => {
    if (!isOwner(ctx)) return ctx.reply(`${e('🚫')} This command is for the owner only.`, { parse_mode: 'HTML' });
    await ctx.reply(`${e('📢')} Who should receive this broadcast?`, {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [buildButton('👥', 'All Users', { callback_data: 'bdc:all' })],
          [buildButton('🎯', 'Targeted Users', { callback_data: 'bdc:target' })],
          [buildButton('📢', 'All Groups', { callback_data: 'bdc:groups' })]
        ]
      }
    });
  };

  bot.action('bdc:all', async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    await ctx.answerCbQuery();
    await ctx.editMessageText(`${e('📝')} Send the broadcast text now (it will go to all users):`, { parse_mode: 'HTML' });
    stateMachine.setState(ctx.from.id, async (ctx2, text) => {
      stateMachine.clearState(ctx2.from.id);
      await runUserBroadcast(ctx2, db.allUserIds(), text);
    });
  });

  bot.action('bdc:target', async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      `${e('🎯')} Send the target user IDs (comma-separated for multiple):\n<code>988373636</code> or <code>585884777,88387337,7282828</code>`,
      { parse_mode: 'HTML' }
    );
    stateMachine.setState(ctx.from.id, async (ctx2, idsText) => {
      const ids = idsText.split(',').map((s) => s.trim()).filter((s) => /^\d+$/.test(s)).map(Number);
      if (!ids.length) {
        stateMachine.clearState(ctx2.from.id);
        return ctx2.reply(`${e('❌')} No valid ID found, run /bdc again.`, { parse_mode: 'HTML' });
      }
      await ctx2.reply(`${e('📝')} Now send the broadcast text:`, { parse_mode: 'HTML' });
      stateMachine.setState(ctx2.from.id, async (ctx3, text) => {
        stateMachine.clearState(ctx3.from.id);
        await runUserBroadcast(ctx3, ids, text);
      });
    });
  });

  bot.action('bdc:groups', async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    await ctx.answerCbQuery();
    await ctx.editMessageText(`${e('📝')} Send the broadcast text now (it will go to groups):`, { parse_mode: 'HTML' });
    stateMachine.setState(ctx.from.id, async (ctx2, text) => {
      stateMachine.clearState(ctx2.from.id);
      await runGroupBroadcast(ctx2, text);
    });
  });

  async function runUserBroadcast(ctx, userIds, text) {
    await ctx.reply(`${e('⏳')} Starting broadcast (${userIds.length} users)...`, { parse_mode: 'HTML' });
    let sent = 0, failed = 0;
    for (const id of userIds) {
      try {
        await ctx.telegram.sendMessage(id, text);
        sent++;
      } catch {
        failed++;
      }
      await sleep(40); // stay well under Telegram's rate limits
    }
    db.bumpBroadcastStat(sent);
    await ctx.reply(`${e('✅')} Broadcast complete.\n${e('🚀')} Sent: ${sent}\n${e('❌')} Failed: ${failed}`, { parse_mode: 'HTML' });
  }

  async function runGroupBroadcast(ctx, text) {
    const isMaster = String(ctx.from.id) === config.OWNER_ID;
    const registry = getRegistry ? getRegistry() : {};
    const targets = []; // { telegram, chatId }

    if (isMaster) {
      // The master gets every group across every bot (main + all clones).
      for (const [tok, botInst] of Object.entries(registry)) {
        for (const c of db.getChatsForToken(tok)) {
          targets.push({ telegram: botInst.telegram, chatId: c.chat_id });
        }
      }
    } else {
      // A clone owner only gets groups where THIS bot is present AND
      // where they are personally an admin.
      for (const c of db.getChatsForToken(token)) {
        try {
          const member = await bot.telegram.getChatMember(c.chat_id, ctx.from.id);
          if (['administrator', 'creator'].includes(member.status)) {
            targets.push({ telegram: bot.telegram, chatId: c.chat_id });
          }
        } catch { /* skip chats we can't check */ }
      }
    }

    if (!targets.length) {
      return ctx.reply(`${e('⚠️')} No groups found to broadcast to.`, { parse_mode: 'HTML' });
    }

    await ctx.reply(`${e('⏳')} Starting broadcast (${targets.length} groups)...`, { parse_mode: 'HTML' });
    let sent = 0, failed = 0;
    for (const t of targets) {
      try {
        await t.telegram.sendMessage(t.chatId, text);
        sent++;
      } catch {
        failed++;
      }
      await sleep(40);
    }
    db.bumpBroadcastStat(sent);
    await ctx.reply(`${e('✅')} Broadcast complete.\n${e('🚀')} Sent: ${sent}\n${e('❌')} Failed: ${failed}`, { parse_mode: 'HTML' });
  }

  return commands;
}

module.exports = { register };
