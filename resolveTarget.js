const db = require('./database');
const mtproto = require('./mtproto');

const found = (u, rest) => ({ target: { id: u.id, first_name: u.first_name, username: u.username }, rest, error: null });

// Priority: tagged name / @username / numeric ID in the command, then the replied message.
async function resolveTarget(ctx, args) {
  const text = (args || '').trim();
  const msg = ctx.message;
  const tm = (msg.entities || []).find((x) => x.type === 'text_mention');
  if (tm) return found(tm.user, msg.text.slice(tm.offset + tm.length).trim());

  const [first = '', ...more] = text.split(/\s+/);
  const rest = more.join(' ');
  if (first.startsWith('@')) {
    let u = db.findUserByUsername(first);
    if (!u && ctx.chat && ctx.chat.type !== 'private') {
      const admins = await ctx.telegram.getChatAdministrators(ctx.chat.id).catch(() => []);
      u = admins.map((a) => a.user).find((a) => a.username?.toLowerCase() === first.slice(1).toLowerCase());
    }
    u = u || await mtproto.resolveUsername(ctx.telegram.token, first);
    return u ? found(u, rest) : { target: null, rest, error: 'username_not_found' };
  }
  if (/^\d{5,}$/.test(first)) {
    const u = db.getUserById(Number(first));
    return found({ id: Number(first), first_name: u?.first_name || '', username: u?.username }, rest);
  }
  if (msg.reply_to_message) return found(msg.reply_to_message.from, text);
  return { target: null, rest: text, error: 'no_target' };
}

module.exports = { resolveTarget };
