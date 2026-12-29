const config = require('./config');

/**
 * True if the sender is either:
 *  - the master bot owner (config.OWNER_ID), across EVERY bot instance, or
 *  - the person who created THIS specific bot instance (ctx.instanceOwnerId,
 *    set via bot.context in botFactory.js).
 * This lets the master and a clone's own creator manage a group through
 * their bot even if they aren't formally a Telegram admin there.
 */
function isOwner(ctx) {
  if (String(ctx.from.id) === config.OWNER_ID) return true;
  if (ctx.instanceOwnerId && String(ctx.from.id) === String(ctx.instanceOwnerId)) return true;
  return false;
}

async function isAdmin(ctx) {
  if (!ctx.chat || ctx.chat.type === 'private') return false;
  if (isOwner(ctx)) return true;
  try {
    const member = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id);
    return member.status === 'administrator' || member.status === 'creator';
  } catch {
    return false;
  }
}

module.exports = { isOwner, isAdmin };
