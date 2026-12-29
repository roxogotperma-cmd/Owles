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
  { command: "mm", description: "Start escrow with an MM" },
  { command: "escrow", description: "Start escrow with an MM" },
  { command: "form", description: "Show the form of a deal" },
  { command: "info", description: "Full info of a deal" },
  { command: "dinfo", description: "Deal details" },
  { command: "deals", description: "A user's deals" },
  { command: "pdeals", description: "A user's unfinished deals" },
  { command: "active", description: "Active deals" },
  { command: "pending", description: "Pending deals" },
  { command: "completed", description: "Completed deals" },
  { command: "edit", description: "MM: correct a deal form" },
  { command: "recived", description: "MM: funds received" },
  { command: "release", description: "MM: release to seller" },
  { command: "refund", description: "MM: refund to buyer" },
  { command: "sent", description: "MM: payment sent" },
  { command: "comp", description: "MM: mark completed" },
  { command: "close", description: "MM: close a deal" },
  { command: "dlt", description: "MM: delete a deal" },
  { command: "addmm", description: "Owner: add escrow MM" },
  { command: "rmmm", description: "Owner: remove escrow MM" }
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
    for (const type of ['default', 'all_group_chats', 'all_chat_administrators']) {
      bot.telegram.setMyCommands(COMMAND_MENU, { scope: { type } })
        .catch((e) => console.error('[menu]', e.description || e.message));
    }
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
      if (ctx.chat.type !== 'private') await ctx.deleteMessage().catch(() => {});
    }
  });

  bot.catch((err) => {
    console.error('[bot error]', err);
  });

  return bot;
}

module.exports = { createBotInstance };
