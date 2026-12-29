const { Telegraf } = require('telegraf');
const db = require('./database');
const stateMachine = require('./stateMachine');

const moderation = require('./moderation');
const lock = require('./lock');
const forcejoin = require('./forcejoin');
const links = require('./links');
const idFeature = require('./id');
const broadcast = require('./broadcast');
const stats = require('./stats');
const rep = require('./rep');
const botAccess = require('./botAccess');
const clone = require('./clone');
const ownerPanel = require('./ownerPanel');
const panel = require('./panel');
const warn = require('./warn');
const filters = require('./filters');
const welcome = require('./welcome');
const antiflood = require('./antiflood');
const extras = require('./extras');
const escrow = require('./escrow');

const COMMAND_MENU = [
  { command: 'mm', description: 'Start escrow with an MM' },
  { command: 'escrow', description: 'Start escrow with an MM' },
  { command: 'addmm', description: 'GC owner: add escrow MM' },
  { command: 'rmmm', description: 'GC owner: remove escrow MM' },
  { command: 'edit', description: 'MM: correct a deal form' },
  { command: 'recived', description: 'MM: funds received' },
  { command: 'release', description: 'MM: release to seller' },
  { command: 'refund', description: 'MM: refund to buyer' },
  { command: 'sent', description: 'MM: payment sent, complete deal' },
  { command: 'comp', description: 'MM: mark deal completed' },
  { command: 'close', description: 'MM: close a deal' },
  { command: 'dlt', description: 'MM: delete a deal' },
  { command: 'dinfo', description: 'Deal details' },
  { command: 'pending', description: 'Pending deals' },
  { command: 'active', description: 'Active deals' },
  { command: 'completed', description: 'Completed deals' },
  { command: 'deals', description: 'A user\'s deals' },
  { command: 'pdeals', description: 'A user\'s unfinished deals' },
  { command: 'mention', description: 'all: tag every member' },
  { command: 'purge', description: 'Delete from replied message' },
  { command: 'backupnow', description: 'Owner: back up database now' },
  { command: 'start', description: 'Open the bot panel' },
  { command: 'ban', description: 'Ban a user (optional duration + reason)' },
  { command: 'mute', description: 'Mute a user (optional duration + reason)' },
  { command: 'kick', description: 'Remove a user from the group' },
  { command: 'kickme', description: 'Leave the group yourself' },
  { command: 'gban', description: 'Globally ban a user across all groups' },
  { command: 'ungban', description: 'Remove a global ban' },
  { command: 'promote', description: 'Promote a user to admin' },
  { command: 'demote', description: 'Demote an admin' },
  { command: 'approve', description: 'Exempt a user from filters/restrictions' },
  { command: 'unapprove', description: 'Remove a user\'s exemption' },
  { command: 'warn', description: 'Warn a user' },
  { command: 'dwarn', description: 'Warn a user and delete their message' },
  { command: 'warncount', description: 'Set warnings needed before a ban' },
  { command: 'resetwarn', description: 'Reset a user\'s warnings' },
  { command: 'filter', description: 'Save an auto-reply (reply to a message)' },
  { command: 'filters', description: 'List saved filters' },
  { command: 'stopfilter', description: 'Remove a filter' },
  { command: 'welcome', description: 'Set the welcome message' },
  { command: 'antiflood', description: 'Mute users who flood consecutively' },
  { command: 'lockall', description: 'Lock the group (admins only can chat)' },
  { command: 'unlockall', description: 'Unlock the group' },
  { command: 'forcejoin', description: 'Require membership of a channel/group' },
  { command: 'links', description: 'Toggle the link/mention filter' },
  { command: 'id', description: 'Show your ID / a user\'s ID' },
  { command: 'rep', description: 'Reply to a message via its link' },
  { command: 'bdc', description: 'Broadcast a message (owner only)' },
  { command: 'stats', description: 'Show bot usage stats' },
  { command: 'createbot', description: 'Create your own group manager bot' },
  { command: 'mybots', description: 'Manage your clone bots (owner only)' }
];

/**
 * Builds a fully-wired Telegraf bot instance.
 * @param {string} token
 * @param {number} instanceOwnerId - the Telegram ID that owns THIS bot
 *   (config.OWNER_ID for the main bot, or the clone's registered owner).
 * @param {object} deps
 * @param {function} deps.launchCloneFn - async (token, ownerId) => username
 * @param {function} deps.terminateCloneFn - async (token) => void
 * @param {function} deps.getRegistry - () => { [token]: TelegrafBotInstance }
 * @param {boolean} deps.isMainBot - only the main bot gets the clone-creation
 *   and clone-management (owner panel) features.
 */
function createBotInstance(token, instanceOwnerId, deps = {}) {
  const { launchCloneFn, terminateCloneFn, getRegistry, isMainBot } = deps;
  const bot = new Telegraf(token);

  // Makes ctx.instanceOwnerId available in every handler (used by permissions.js).
  bot.context.instanceOwnerId = instanceOwnerId;

  let botUsername = null;
  bot.telegram.getMe().then((me) => {
    botUsername = me.username;
    bot.telegram.setMyCommands(COMMAND_MENU).catch(() => { /* non-critical */ });
  }).catch(() => {});
  const getBotUsername = () => botUsername;

  // 1) Bot-level access gate (must run before anything else)
  const accessCommands = botAccess.register(bot);

  // 2) Track every user/chat we see, daily message counter, and which groups
  //    this specific bot token is active in (needed for cross-bot /bdc).
  bot.use(async (ctx, next) => {
    if (ctx.from) db.upsertUser(ctx.from, ctx.chat ? ctx.chat.id : null);
    if (ctx.chat) {
      db.ensureChat(ctx.chat.id, ctx.chat.title);
      if (ctx.from && ctx.chat.type !== 'private') db.addMember(ctx.chat.id, ctx.from.id);
      if (ctx.chat.type !== 'private') db.upsertBotChat(token, ctx.chat.id, ctx.chat.title);
    }
    if (ctx.message) db.bumpMsgStat();
    return next();
  });

  // Stop tracking a group once the bot is removed from it.
  bot.on('my_chat_member', (ctx) => {
    const status = ctx.myChatMember.new_chat_member.status;
    if (status === 'left' || status === 'kicked') {
      db.removeBotChat(token, ctx.chat.id);
    }
  });

  // 3) Pending multi-step DM flows (appeal text, broadcast text, clone wizard, verification code)
  bot.use(async (ctx, next) => {
    const msg = ctx.message;
    if (ctx.chat && ctx.chat.type === 'private' && msg && msg.text && !msg.text.startsWith('/') && !msg.text.startsWith('.') && !msg.text.startsWith('!')) {
      if (stateMachine.hasState(ctx.from.id)) {
        await stateMachine.handle(ctx, msg.text);
        return;
      }
    }
    return next();
  });

  // 4) Group protections (order matters: gban -> antiflood -> forcejoin -> links -> filters -> welcome)
  const modCommands = moderation.register(bot, getBotUsername);
  const lockCommands = lock.register(bot);
  const warnCommands = warn.register(bot);
  const antifloodCommands = antiflood.register(bot);
  const forcejoinCommands = forcejoin.register(bot);
  const linksCommands = links.register(bot);
  const filtersCommands = filters.register(bot);
  const welcomeCommands = welcome.register(bot, getBotUsername);

  // 5) Feature commands
  const idCommands = idFeature.register(bot);
  const broadcastCommands = broadcast.register(bot, token, getRegistry);
  const statsCommands = stats.register(bot);
  const repCommands = rep.register(bot);
  const panelCommands = panel.register(bot);

  let cloneCommands = {};
  let ownerPanelCommands = {};
  if (isMainBot) {
    cloneCommands = clone.register(bot, launchCloneFn);
    ownerPanelCommands = ownerPanel.register(bot, terminateCloneFn);
  }

  const extraCommands = extras.register(bot);
  const escrowCommands = escrow.register(bot);

  const commands = Object.assign(
    {}, extraCommands, escrowCommands,
    accessCommands, modCommands, lockCommands, warnCommands, antifloodCommands,
    forcejoinCommands, linksCommands, filtersCommands, welcomeCommands,
    idCommands, broadcastCommands, statsCommands, repCommands, panelCommands,
    cloneCommands, ownerPanelCommands
  );

  // 6) Command router: works with "/", "." AND "!" prefixes
  bot.on('text', async (ctx) => {
    const text = ctx.message.text;
    if (!(text.startsWith('/') || text.startsWith('.') || text.startsWith('!'))) return;
    const match = text.match(/^[\/.!](\w+)(?:@\w+)?\s*([\s\S]*)$/);
    if (!match) return;
    const cmd = match[1].toLowerCase();
    const args = match[2];
    if (commands[cmd]) {
      try {
        await commands[cmd](ctx, args);
      } catch (err) {
        console.error(`[cmd:${cmd}]`, err);
      }
    }
  });

  bot.catch((err) => {
    console.error('[bot error]', err);
  });

  return bot;
}

module.exports = { createBotInstance };
