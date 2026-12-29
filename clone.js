const { Telegraf } = require('telegraf');
const config = require('./config');
const db = require('./database');
const { e, buildButton } = require('./emoji.js');
const { htmlEscape } = require('./parse');
const stateMachine = require('./stateMachine');
const { isOwner } = require('./permissions');

/**
 * launchCloneFn: async (token, ownerId) => Promise<botUsername>
 * Provided by index.js, actually builds + launches a new Telegraf instance.
 * This feature (and its approval workflow) is only registered on the MAIN
 * bot instance - see botFactory.js's isMainBot flag.
 */
function register(bot, launchCloneFn) {
  const commands = {};

  commands.createbot = (ctx) => startCloneWizard(ctx);

  bot.action('clone:create', async (ctx) => {
    await ctx.answerCbQuery();
    await startCloneWizard(ctx);
  });

  async function startCloneWizard(ctx) {
    await ctx.reply(`${e('🤖')} Let's set up your own Group Manager bot.\n${e('📝')} First, what should it be called?`, { parse_mode: 'HTML' });
    stateMachine.setState(ctx.from.id, async (ctx2, name) => {
      stateMachine.clearState(ctx2.from.id);
      await ctx2.reply(`${e('🔤')} Got it. Now send its <b>@username</b> (the one BotFather gave you):`, { parse_mode: 'HTML' });
      stateMachine.setState(ctx2.from.id, async (ctx3, username) => {
        stateMachine.clearState(ctx3.from.id);
        await ctx3.reply(`${e('🔗')} Now send the <b>bot token</b> from BotFather:`, { parse_mode: 'HTML' });
        stateMachine.setState(ctx3.from.id, async (ctx4, token) => {
          stateMachine.clearState(ctx4.from.id);
          await ctx4.reply(`${e('👤')} Last thing — the <b>owner's Telegram ID</b> (who will control this bot):`, { parse_mode: 'HTML' });
          stateMachine.setState(ctx4.from.id, async (ctx5, ownerIdText) => {
            stateMachine.clearState(ctx5.from.id);
            await submitForApproval(ctx5, { name, username: username.replace('@', ''), token: token.trim(), ownerId: ownerIdText.trim() });
          });
        });
      });
    });
  }

  async function submitForApproval(ctx, data) {
    if (!/^\d+:[\w-]+$/.test(data.token)) {
      return ctx.reply(`${e('❌')} That doesn't look like a valid token. Run /createbot to try again.`, { parse_mode: 'HTML' });
    }
    if (!/^\d+$/.test(data.ownerId)) {
      return ctx.reply(`${e('❌')} The owner ID must be numeric. Run /createbot to try again.`, { parse_mode: 'HTML' });
    }

    const testBot = new Telegraf(data.token);
    let me;
    try {
      me = await testBot.telegram.getMe();
    } catch {
      return ctx.reply(`${e('❌')} That token isn't valid. Double-check it and run /createbot again.`, { parse_mode: 'HTML' });
    }

    const requestId = db.addCloneRequest(data.token, Number(data.ownerId), me.username, data.name, ctx.from.id);

    await ctx.reply(
      `${e('⏳')} Your bot <b>${htmlEscape(data.name)}</b> (@${me.username}) has been submitted for approval. You'll be notified once it's reviewed.`,
      { parse_mode: 'HTML' }
    );

    for (const ownerId of config.OWNER_IDS) {
      try {
        await ctx.telegram.sendMessage(
          ownerId,
          `${e('🤖')} <b>New Bot Request</b>\n${e('📝')} Name: ${htmlEscape(data.name)}\n${e('🔤')} Username: @${me.username}\n` +
          `${e('👤')} Owner ID: <code>${data.ownerId}</code>\n${e('👤')} Requested by: <code>${ctx.from.id}</code>`,
          {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[
                buildButton('✅', 'Approve', { callback_data: `cloneapprove:${requestId}` }),
                buildButton('❌', 'Reject', { callback_data: `clonereject:${requestId}` })
              ]]
            }
          }
        );
      } catch { /* master hasn't opened a DM with the bot yet, ignore */ }
    }
  }

  bot.action(/^cloneapprove:(\d+)$/, async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    const reqId = Number(ctx.match[1]);
    const request = db.getCloneRequest(reqId);
    if (!request || request.status !== 'pending') {
      return ctx.answerCbQuery('Already handled or not found', { show_alert: true });
    }

    db.setCloneRequestStatus(reqId, 'approved');
    db.addClone(request.token, request.owner_id, request.bot_username, request.name);

    try {
      await launchCloneFn(request.token, request.owner_id);
    } catch (err) {
      await ctx.answerCbQuery('Failed to launch: ' + err.message, { show_alert: true });
      return;
    }

    await ctx.answerCbQuery('Approved');
    await ctx.editMessageText(`${e('✅')} Approved — @${request.bot_username} is now live.`, { parse_mode: 'HTML' });

    try {
      await ctx.telegram.sendMessage(
        request.requested_by,
        `${e('✅')} <b>${htmlEscape(request.name)}</b> has been approved and is now live!\n${e('🤖')} @${request.bot_username}`,
        {
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [[buildButton('➕', 'Add to Group', { url: `https://t.me/${request.bot_username}?startgroup=true` })]] }
        }
      );
    } catch { /* ignore if we can't reach them */ }
  });

  bot.action(/^clonereject:(\d+)$/, async (ctx) => {
    if (!isOwner(ctx)) return ctx.answerCbQuery('Owner only', { show_alert: true });
    const reqId = Number(ctx.match[1]);
    const request = db.getCloneRequest(reqId);
    if (!request || request.status !== 'pending') {
      return ctx.answerCbQuery('Already handled or not found', { show_alert: true });
    }

    db.setCloneRequestStatus(reqId, 'rejected');
    await ctx.answerCbQuery('Rejected');
    await ctx.editMessageText(`${e('❌')} Rejected — @${request.bot_username}`, { parse_mode: 'HTML' });

    try {
      await ctx.telegram.sendMessage(
        request.requested_by,
        `${e('❌')} Your bot request for <b>${htmlEscape(request.name)}</b> was not approved.`,
        { parse_mode: 'HTML' }
      );
    } catch { /* ignore */ }
  });

  return commands;
}

module.exports = { register };
