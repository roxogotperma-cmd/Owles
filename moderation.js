const db = require('./database');
const { isAdmin, isOwner } = require('./permissions');
const { resolveTarget } = require('./resolveTarget');
const { parseDurationReason, untilDateFromDuration, humanizeDuration, htmlEscape } = require('./parse');
const { e, buildButton } = require('./emoji.js');

const UNMUTED_PERMS = {
  can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true,
  can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true,
  can_send_other_messages: true, can_add_web_page_previews: true, can_invite_users: true
};
const MUTED_PERMS = Object.fromEntries(Object.keys(UNMUTED_PERMS).map(k => [k, false]));

function mention(target) {
  const name = htmlEscape(target.first_name || target.username || target.id);
  return `<a href="tg://user?id=${target.id}">${name}</a>`;
}

function appealUrl(botUsername, chatId, type, targetId) {
  return `https://t.me/${botUsername}?start=appeal_${type}_${chatId}_${targetId}`;
}

function register(bot, botUsernameGetter) {
  const commands = {};

  commands.ban = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, rest, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });

    const { duration, reason } = parseDurationReason(rest);
    const untilDate = untilDateFromDuration(duration);
    try {
      await ctx.telegram.banChatMember(ctx.chat.id, target.id, { until_date: untilDate });
    } catch (err) {
      return ctx.reply(`${e('❌')} Could not ban: ${htmlEscape(err.description || err.message)}`, { parse_mode: 'HTML' });
    }

    const durText = humanizeDuration(duration);
    const reasonText = reason ? htmlEscape(reason) : 'Not specified';
    await ctx.reply(
      `${e('🚫')} <b>User Banned</b>\n${mention(target)}\n${e('⏱️')} Duration: ${durText}\n${e('📝')} Reason: ${reasonText}`,
      {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [buildButton('✅', 'Unban', { callback_data: `unban:${target.id}` })],
            [buildButton('📨', 'Appeal', { url: appealUrl(botUsernameGetter(), ctx.chat.id, 'ban', target.id) })]
          ]
        }
      }
    );
  };

  commands.mute = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, rest, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });

    const { duration, reason } = parseDurationReason(rest);
    const untilDate = untilDateFromDuration(duration);
    try {
      await ctx.telegram.restrictChatMember(ctx.chat.id, target.id, { permissions: MUTED_PERMS, until_date: untilDate });
    } catch (err) {
      return ctx.reply(`${e('❌')} Could not mute: ${htmlEscape(err.description || err.message)}`, { parse_mode: 'HTML' });
    }

    const durText = humanizeDuration(duration);
    const reasonText = reason ? htmlEscape(reason) : 'Not specified';
    await ctx.reply(
      `${e('🔇')} <b>User Muted</b>\n${mention(target)}\n${e('⏱️')} Duration: ${durText}\n${e('📝')} Reason: ${reasonText}`,
      {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [buildButton('🔊', 'Unmute', { callback_data: `unmute:${target.id}` })],
            [buildButton('📨', 'Appeal', { url: appealUrl(botUsernameGetter(), ctx.chat.id, 'mute', target.id) })]
          ]
        }
      }
    );
  };

  commands.kick = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    try {
      await ctx.telegram.banChatMember(ctx.chat.id, target.id);
      await ctx.telegram.unbanChatMember(ctx.chat.id, target.id, { only_if_banned: true });
    } catch (err) {
      return ctx.reply(`${e('❌')} Could not kick: ${htmlEscape(err.description || err.message)}`, { parse_mode: 'HTML' });
    }
    await ctx.reply(`${e('👢')} ${mention(target)} has been removed from the group.`, { parse_mode: 'HTML' });
  };

  commands.kickme = async (ctx) => {
    if (ctx.chat.type === 'private') return;
    try {
      await ctx.telegram.banChatMember(ctx.chat.id, ctx.from.id);
      await ctx.telegram.unbanChatMember(ctx.chat.id, ctx.from.id, { only_if_banned: true });
      await ctx.reply(`${e('👋')} Alright, see you around!`, { parse_mode: 'HTML' });
    } catch (err) {
      await ctx.reply(`${e('❌')} ${htmlEscape(err.description || err.message)}`, { parse_mode: 'HTML' });
    }
  };

  commands.gban = async (ctx, args) => {
    if (!isOwner(ctx) && !(await isAdmin(ctx))) {
      return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    }
    const { target, rest, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    const { reason } = parseDurationReason(rest);
    db.addGban(target.id, reason, ctx.from.id);
    if (ctx.chat.type !== 'private') {
      try { await ctx.telegram.banChatMember(ctx.chat.id, target.id); } catch { /* ignore */ }
    }
    await ctx.reply(`${e('🌍')} ${mention(target)} has been globally banned.`, { parse_mode: 'HTML' });
  };

  commands.ungban = async (ctx, args) => {
    if (!isOwner(ctx)) return ctx.reply(`${e('🚫')} Owner only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user.`, { parse_mode: 'HTML' });
    db.removeGban(target.id);
    await ctx.reply(`${e('✅')} Global ban removed.`, { parse_mode: 'HTML' });
  };

  commands.promote = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    try {
      await ctx.telegram.promoteChatMember(ctx.chat.id, target.id, {
        can_change_info: false, can_delete_messages: true, can_invite_users: true,
        can_restrict_members: true, can_pin_messages: true, can_promote_members: false
      });
    } catch (err) {
      return ctx.reply(`${e('❌')} ${htmlEscape(err.description || err.message)}`, { parse_mode: 'HTML' });
    }
    await ctx.reply(`${e('👑')} ${mention(target)} is now an admin.`, { parse_mode: 'HTML' });
  };

  commands.demote = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    try {
      await ctx.telegram.promoteChatMember(ctx.chat.id, target.id, {
        can_change_info: false, can_delete_messages: false, can_invite_users: false,
        can_restrict_members: false, can_pin_messages: false, can_promote_members: false
      });
    } catch (err) {
      return ctx.reply(`${e('❌')} ${htmlEscape(err.description || err.message)}`, { parse_mode: 'HTML' });
    }
    await ctx.reply(`${e('📉')} ${mention(target)} has been demoted.`, { parse_mode: 'HTML' });
  };

  // ---- Approve / Unapprove: exempts a user from auto-filters (links, force-join) in this chat ----
  commands.approve = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    db.approveUser(ctx.chat.id, target.id);
    await ctx.reply(
      `${e('✅')} <b>User Approved</b>\n${mention(target)} is now exempt from the links filter and force-join check in this group.`,
      { parse_mode: 'HTML' }
    );
  };

  commands.unapprove = async (ctx, args) => {
    if (ctx.chat.type === 'private') return;
    if (!(await isAdmin(ctx))) return ctx.reply(`${e('🚫')} This command is for admins only.`, { parse_mode: 'HTML' });
    const { target, error } = await resolveTarget(ctx, args);
    if (error) return ctx.reply(`${e('⚠️')} Specify a user by replying to their message, or with @username / ID.`, { parse_mode: 'HTML' });
    db.unapproveUser(ctx.chat.id, target.id);
    await ctx.reply(`${e('✅')} ${mention(target)}'s approval has been removed.`, { parse_mode: 'HTML' });
  };

  // ---- callback buttons ----
  bot.action(/^unban:(-?\d+)$/, async (ctx) => {
    if (!(await isAdmin(ctx))) return ctx.answerCbQuery('Admins only', { show_alert: true });
    const userId = ctx.match[1];
    try {
      await ctx.telegram.unbanChatMember(ctx.chat.id, userId, { only_if_banned: true });
      await ctx.answerCbQuery('Unbanned');
      await ctx.editMessageReplyMarkup({ inline_keyboard: [[buildButton('✅', 'Unbanned', { callback_data: 'noop' })]] });
    } catch (err) {
      await ctx.answerCbQuery('Failed: ' + (err.description || err.message), { show_alert: true });
    }
  });

  bot.action(/^unmute:(-?\d+)$/, async (ctx) => {
    if (!(await isAdmin(ctx))) return ctx.answerCbQuery('Admins only', { show_alert: true });
    const userId = ctx.match[1];
    try {
      await ctx.telegram.restrictChatMember(ctx.chat.id, userId, { permissions: UNMUTED_PERMS });
      await ctx.answerCbQuery('Unmuted');
      await ctx.editMessageReplyMarkup({ inline_keyboard: [[buildButton('🔊', 'Unmuted', { callback_data: 'noop' })]] });
    } catch (err) {
      await ctx.answerCbQuery('Failed: ' + (err.description || err.message), { show_alert: true });
    }
  });

  bot.action('noop', (ctx) => ctx.answerCbQuery());

  // Global enforcement: auto-ban anyone globally gbanned who tries to message in a group.
  bot.use(async (ctx, next) => {
    if (ctx.chat && ctx.chat.type !== 'private' && ctx.from && db.isGbanned(ctx.from.id)) {
      try {
        await ctx.telegram.banChatMember(ctx.chat.id, ctx.from.id);
        if (ctx.message) await ctx.deleteMessage();
      } catch { /* bot may not be admin here, ignore */ }
      return;
    }
    return next();
  });

  return commands;
}

module.exports = { register, UNMUTED_PERMS, MUTED_PERMS };
