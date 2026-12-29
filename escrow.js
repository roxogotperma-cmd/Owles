const db = require('./database');
const config = require('./config');
const ai = require('./ai');
const { FEES, feeFor } = require('./fees');
const { resolveTarget } = require('./resolveTarget');
const { htmlEscape: h } = require('./parse');

db.raw.exec(`
CREATE TABLE IF NOT EXISTS escrow_mms (chat_id INTEGER, user_id INTEGER, name TEXT, username TEXT, PRIMARY KEY (chat_id, user_id));
CREATE TABLE IF NOT EXISTS deals (no INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, status TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS deal_msgs (chat_id INTEGER, msg_id INTEGER, no INTEGER, at INTEGER, PRIMARY KEY (chat_id, msg_id));
`);
const q = (sql) => db.raw.prepare(sql);
const HTML = { parse_mode: 'HTML' };
const FIELDS = ['amt', 'about', 'time', 'condition', 'buyer', 'seller'];
const GROUPS = { pending: ['form', 'confirm', 'confirmed'], active: ['funded', 'releasing'], completed: ['completed'] };

const load = (chat, no) => {
  const r = q('SELECT * FROM deals WHERE no = ? AND chat_id = ?').get(no, chat);
  return r && { ...JSON.parse(r.data), no: r.no, chat: r.chat_id, status: r.status };
};
const save = (d) => q('UPDATE deals SET status = ?, data = ? WHERE no = ?').run(d.status, JSON.stringify(d), d.no);
const all = (chat) => q('SELECT no FROM deals WHERE chat_id = ? ORDER BY no').all(chat).map((r) => load(chat, r.no));
const track = (chat, msgId, no, at = Math.floor(Date.now() / 1000)) =>
  q('INSERT OR IGNORE INTO deal_msgs VALUES (?, ?, ?, ?)').run(chat, msgId, no, at);
const dealOfMsg = (chat, msgId) => q('SELECT no FROM deal_msgs WHERE chat_id = ? AND msg_id = ?').get(chat, msgId)?.no;

async function say(ctx, d, text, extra = {}) {
  const m = await ctx.reply(text, { ...HTML, ...extra });
  if (d) track(ctx.chat.id, m.message_id, d.no);
  return m;
}
const note = (ctx, t) => ctx.reply(`<blockquote>${t}</blockquote>`, HTML);

const tag = (p) => !p ? '<code>-</code>' : p.id
  ? `<a href="tg://user?id=${p.id}">${h(p.username ? '@' + p.username : p.name || p.id)}</a>` : h('@' + p.username);
const is = (p, u) => !!p && (p.id ? p.id === u.id : !!u.username && p.username.toLowerCase() === u.username.toLowerCase());
const head = (d, title) => `<b>${title} | Deal <code>x${d.no}</code></b>\nBuyer: ${tag(d.buyer)}\nSeller: ${tag(d.seller)}\nMM: ${tag(d.mm)}`;
const money = (d, n) => `<code>${d.cur === 'INR' ? '₹' : '$'}${Number(n.toFixed(2))}</code>`;
const manages = (ctx, d) => ctx.from.id === d.mm.id || config.isMaster(ctx.from.id);

async function isGcOwner(ctx) {
  if (config.isMaster(ctx.from.id)) return true;
  const m = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id).catch(() => null);
  return m?.status === 'creator';
}

function parseMoney(s) {
  const m = String(s || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k\b)?/i);
  const cur = /₹|inr|\brs\b|\d\s*rs\b|rupee/i.test(s) ? 'INR' : /\$|usdt?\b|dollar/i.test(s) ? 'USD' : null;
  return m && cur ? { amount: Number(m[1]) * (m[2] ? 1000 : 1), cur } : null;
}

function parseFields(text) {
  const out = {};
  const keys = { amt: '(?:deal[ \\t]*)?am(?:oun)?t', about: '(?:deal[ \\t]*)?(?:abt|about)', time: 'time(?:[ \\t]*taken)?', condition: 'conditions?', buyer: 'buyer', seller: 'seller' };
  for (const [k, re] of Object.entries(keys)) {
    const m = text.match(new RegExp(`^\\W*(?:${re})[ \\t]*[:=\\-][ \\t]*(.+)$`, 'im'));
    if (m) out[k] = m[1].trim();
  }
  const both = text.match(/^\W*buyer[ \t]*\/[ \t]*seller[ \t]*[:=\-][ \t]*([^\/\n]*)\/(.*)$/im);
  if (both) {
    if (both[1].trim()) out.buyer = both[1].trim();
    if (both[2].trim()) out.seller = both[2].trim();
  }
  // no labels at all: recognise each line by its content, in any order
  if (!Object.keys(out).length) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const take = (test) => {
      const n = lines.findIndex(test);
      return n < 0 ? undefined : lines.splice(n, 1)[0];
    };
    const people = take((l) => l.split('/').length === 2 && /@|\d{5,}/.test(l)) || take((l) => l.split('/').length === 2);
    if (people) [out.buyer, out.seller] = people.split('/').map((x) => x.trim());
    out.amt = take((l) => l.length <= 20 && parseMoney(l));
    out.time = take((l) => /^(\d+(\.\d+)?\s*(s|sec|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|weeks?)\b.{0,10}|instant)$/i.test(l));
    [out.about] = lines;
    out.condition = lines.slice(1).join(' ');
  }
  return out;
}

async function party(ctx, value) {
  const tm = (ctx.message.entities || []).find((x) => x.type === 'text_mention' && value.includes(ctx.message.text.substr(x.offset, x.length)));
  if (tm) return { id: tm.user.id, username: tm.user.username, name: tm.user.first_name };
  const uid = value.match(/^\W*(\d{5,})\b/)?.[1];
  if (uid) {
    const m = await ctx.telegram.getChatMember(ctx.chat.id, Number(uid)).catch(() => null);
    return { id: Number(uid), username: m?.user?.username, name: m?.user?.first_name };
  }
  const username = value.match(/@(\w{4,32})/)?.[1];
  if (!username) return null;
  const { target } = await resolveTarget({ telegram: ctx.telegram, message: { entities: [] } }, '@' + username);
  return { id: target?.id, username, name: target?.first_name };
}

const formText = (d) => `<b>Deal <code>x${d.no}</code> ... Deal details</b>
Buyer / seller = ${tag(d.buyer)} / ${tag(d.seller)}
MM = ${tag(d.mm)}
Deal about= <code>${h(d.f.about)}</code>
Deal amount= ${money(d, d.amount)}
Time taken = <code>${h(d.f.time)}</code>
Condition= <code>${h(d.f.condition)}</code>
<blockquote>• Fee will not be refunded in any circumstances
• Make sure to provide all the details correctly</blockquote>`;

const blankForm = (d) => `<b>Deal <code>x${d.no}</code> ... Provide deal details</b> | MM ${tag(d.mm)}
Tap to copy, fill and <b>reply to this message</b>:
<pre>Buyer / seller =  / 
Deal about= 
Deal amount= 
Time taken = 
Condition= </pre>
<blockquote>• Fee will not be refunded in any circumstances
• Make sure to provide all the details correctly
• Buyer / seller: @username, user ID or tag</blockquote>`;

async function sendConfirm(ctx, d) {
  const mark = (ok) => ok ? '✅' : '⏳';
  const sent = await say(ctx, d, `${formText(d)}
Buyer ${mark(d.ok.buyer)}  Seller ${mark(d.ok.seller)}
<i>Wrong details? MM: <code>/edit x${d.no}</code> with the corrected lines.</i>`,
  { reply_markup: { inline_keyboard: [[{ text: '✅ Confirm', callback_data: `cf:${d.no}` }]] } });
  d.forms = [...(d.forms || []), sent.message_id];
  save(d);
}

async function fill(ctx, d, text) {
  let got = parseFields(text);
  if (FIELDS.some((k) => !got[k]) && !d.filled) got = { ...await ai.extract(text), ...got };
  const f = { ...d.f };
  for (const k of FIELDS) if (got[k]) f[k] = String(got[k]).slice(0, 300);
  const missing = FIELDS.filter((k) => !f[k]);
  const cash = parseMoney(f.amt);
  const buyer = got.buyer || !d.buyer ? (f.buyer ? await party(ctx, f.buyer) : null) : d.buyer;
  const seller = got.seller || !d.seller ? (f.seller ? await party(ctx, f.seller) : null) : d.seller;
  if (missing.length || !cash || !buyer || !seller) {
    const why = missing.length ? `Missing: <code>${missing.join(', ')}</code>` : !cash
      ? 'Amount needs a currency, e.g. <code>$50</code> or <code>500 INR</code>' : 'For buyer and seller give @username, user ID, or tag their name';
    return say(ctx, d, `<blockquote>Deal <code>x${d.no}</code>: ${why}. Reply to the form again.</blockquote>`);
  }
  if ((buyer.id && buyer.id === seller.id) || (buyer.username && buyer.username.toLowerCase() === seller.username?.toLowerCase())) return say(ctx, d, '<blockquote>Buyer and seller cannot be the same person.</blockquote>');
  if (!manages(ctx, d) && !is(buyer, ctx.from) && !is(seller, ctx.from)) return say(ctx, d, '<blockquote>Only the buyer, seller or MM can submit this form.</blockquote>');
  Object.assign(d, { f, buyer, seller, ...cash, filled: true, ok: {}, status: 'confirm' });
  save(d);
  await sendConfirm(ctx, d);
}

async function confirmed(ctx, d) {
  d.status = 'confirmed';
  d.fee = feeFor(d.mm.username, d.amount, d.cur);
  save(d);
  await say(ctx, d, `${head(d, 'DEAL CONFIRMED')}
<blockquote>Deal amount = ${money(d, d.amount)}
Fee on the amount = ${money(d, d.fee)}
Total payable = ${money(d, d.amount + d.fee)}</blockquote>
<b>Escrower will send the UPI / QR, please wait!</b>`);
}

const line = (d) => `<code>x${d.no}</code> ${d.status} | ${d.amount ? money(d, d.amount) : '-'} | MM ${tag(d.mm)}`;
const listing = (ctx, title, list) => note(ctx, `<b>${title} (${list.length})</b>\n${list.slice(-25).map(line).join('\n') || 'None'}`);

function register(bot) {
  const commands = {};
  const group = (fn) => async (ctx, args) => ctx.chat.type === 'private' ? null : fn(ctx, args);

  // commands that act on one deal: number from "x5" / "5", or from the replied message
  const onDeal = (name, fn, mmOnly = true) => {
    commands[name] = group(async (ctx, args) => {
      const reply = ctx.message.reply_to_message;
      const no = Number((args || '').match(/^\s*x?(\d+)\b/i)?.[1]) || (reply && dealOfMsg(ctx.chat.id, reply.message_id));
      const d = no && load(ctx.chat.id, no);
      if (!d) return note(ctx, `Deal not found. Usage: <code>/${name} x1</code>`);
      if (mmOnly && !manages(ctx, d)) return note(ctx, `Only the MM of deal <code>x${d.no}</code> can do this.`);
      track(ctx.chat.id, ctx.message.message_id, d.no);
      await fn(ctx, d, (args || '').replace(/^\s*x?\d+\b/i, '').trim());
    });
  };

  commands.addmm = group(async (ctx, args) => {
    if (!(await isGcOwner(ctx))) return note(ctx, 'GC owner only.');
    const { target } = await resolveTarget(ctx, args);
    if (!target) return note(ctx, 'Reply to the MM or use <code>/addmm @username</code>');
    const m = await ctx.telegram.getChatMember(ctx.chat.id, target.id).catch(() => null);
    if (!['administrator', 'creator'].includes(m?.status)) return note(ctx, 'The MM must be a GC admin.');
    q('INSERT OR REPLACE INTO escrow_mms VALUES (?, ?, ?, ?)').run(ctx.chat.id, target.id, m.user.first_name, m.user.username || null);
    await note(ctx, `${h(m.user.first_name)} is now an escrow MM.`);
  });

  commands.rmmm = group(async (ctx, args) => {
    if (!(await isGcOwner(ctx))) return note(ctx, 'GC owner only.');
    const { target } = await resolveTarget(ctx, args);
    if (!target) return note(ctx, 'Reply to the MM or use <code>/rmmm @username</code>');
    q('DELETE FROM escrow_mms WHERE chat_id = ? AND user_id = ?').run(ctx.chat.id, target.id);
    await note(ctx, 'Removed from escrow MMs.');
  });

  commands.mm = commands.escrow = group(async (ctx, args) => {
    const { target } = await resolveTarget(ctx, args);
    const row = target && q('SELECT * FROM escrow_mms WHERE chat_id = ? AND user_id = ?').get(ctx.chat.id, target.id);
    if (!row) return note(ctx, 'Tag an approved escrow MM: <code>.mm @username</code>');
    const m = await ctx.telegram.getChatMember(ctx.chat.id, target.id).catch(() => null);
    if (!['administrator', 'creator'].includes(m?.status)) return note(ctx, 'This MM is no longer a GC admin.');
    if (!FEES[String(m.user.username || '').toLowerCase()]) return note(ctx, 'No fee structure for this MM. Add the username in <code>fees.js</code>.');
    row.username = m.user.username;
    const no = Number(q("INSERT INTO deals (chat_id, status, data) VALUES (?, 'form', '{}')").run(ctx.chat.id).lastInsertRowid);
    const d = { no, chat: ctx.chat.id, status: 'form', f: {}, ok: {}, mm: { id: row.user_id, username: row.username, name: row.name } };
    track(ctx.chat.id, ctx.message.message_id, no);
    const msg = await say(ctx, d, blankForm(d));
    d.formMsg = msg.message_id;
    save(d);
  });

  onDeal('edit', async (ctx, d, rest) => {
    if (!['form', 'confirm'].includes(d.status)) return say(ctx, d, `<blockquote>Deal <code>x${d.no}</code> is already confirmed.</blockquote>`);
    await fill(ctx, d, rest);
  });

  for (const name of ['recived', 'received']) onDeal(name, async (ctx, d) => {
    if (d.status !== 'confirmed') return say(ctx, d, `<blockquote>Deal <code>x${d.no}</code> is not awaiting funds (status: ${d.status}).</blockquote>`);
    d.status = 'funded'; save(d);
    await say(ctx, d, `${head(d, 'FUNDS RECEIVED')}
Amount = ${money(d, d.amount)}
Time for it = <code>${h(d.f.time)}</code>
<blockquote>You guys can proceed with your deal now! Send credentials in DM and continue the deal here.</blockquote>`);
  });

  for (const [name, key, label] of [['release', 'seller', 'RELEASE TO SELLER'], ['refund', 'buyer', 'REFUND TO BUYER']]) {
    onDeal(name, async (ctx, d) => {
      if (!GROUPS.active.includes(d.status)) return say(ctx, d, `<blockquote>Funds are not held for deal <code>x${d.no}</code>.</blockquote>`);
      d.status = 'releasing'; d.action = name; save(d);
      await say(ctx, d, `${head(d, label)}\n<blockquote>${tag(d[key])}, please send your UPI / QR.\nAmount = ${money(d, d.amount)}</blockquote>`);
    });
  }

  for (const name of ['sent', 'comp']) onDeal(name, async (ctx, d) => {
    if (!GROUPS.active.includes(d.status)) return say(ctx, d, `<blockquote>Deal <code>x${d.no}</code> cannot be completed (status: ${d.status}).</blockquote>`);
    d.status = 'completed'; save(d);
    await say(ctx, d, `<b>Deal <code>x${d.no}</code> Completed!</b> Kindly drop a vouch below:
Buyer: ${tag(d.buyer)}
Seller: ${tag(d.seller)}
<blockquote><code>Vouch ${h(d.mm.username ? '@' + d.mm.username : d.mm.name)} for ${d.cur === 'INR' ? '₹' : '$'}${d.amount} deal — smooth &amp; trusted.</code></blockquote>`);
  });

  onDeal('close', async (ctx, d) => {
    if (d.status !== 'completed') { d.status = 'closed'; save(d); }
    await say(ctx, d, `<blockquote>Deal <code>x${d.no}</code> closed. You are ready for the next deal.</blockquote>`);
  });

  // Telegram only lets bots delete messages newer than 48h; DB data goes either way.
  onDeal('dlt', async (ctx, d) => {
    const cutoff = Math.floor(Date.now() / 1000) - 47.9 * 3600;
    const ids = q('SELECT msg_id FROM deal_msgs WHERE no = ? AND at > ?').all(d.no, cutoff).map((r) => r.msg_id);
    for (let i = 0; i < ids.length; i += 100) {
      await ctx.telegram.callApi('deleteMessages', { chat_id: d.chat, message_ids: ids.slice(i, i + 100) }).catch(() => {});
    }
    q('DELETE FROM deal_msgs WHERE no = ?').run(d.no);
    q('DELETE FROM deals WHERE no = ?').run(d.no);
    await note(ctx, `Deal <code>x${d.no}</code> deleted.`);
  });

  onDeal('dinfo', async (ctx, d) => {
    await say(ctx, d, `${head(d, d.status.toUpperCase())}\n<blockquote>Amount: ${d.amount ? money(d, d.amount) : '-'}\nAbout: ${h(d.f.about || '-')}\nTime: ${h(d.f.time || '-')}\nCondition: ${h(d.f.condition || '-')}</blockquote>`);
  }, false);

  onDeal('form', async (ctx, d) => {
    if (d.status === 'confirm') return sendConfirm(ctx, d);
    if (d.status !== 'form') return say(ctx, d, formText(d));
    const msg = await say(ctx, d, blankForm(d));
    d.formMsg = msg.message_id;
    save(d);
  }, false);

  onDeal('info', async (ctx, d) => {
    const cash = (n) => n === undefined ? '-' : money(d, n);
    const who = (p) => p ? `${tag(p)}${p.id ? ` (<code>${p.id}</code>)` : ''}` : '-';
    await say(ctx, d, `<b>Full info | Deal <code>x${d.no}</code></b>
Status: <code>${d.status}</code>${d.action ? ` (${d.action})` : ''}
Buyer: ${who(d.buyer)} ${d.ok.buyer ? '✅' : ''}
Seller: ${who(d.seller)} ${d.ok.seller ? '✅' : ''}
MM: ${who(d.mm)}
<blockquote>About: ${h(d.f.about || '-')}
Amount: ${cash(d.amount)}
Fee: ${cash(d.fee)}
Total payable: ${d.fee === undefined ? '-' : cash(d.amount + d.fee)}
Time: ${h(d.f.time || '-')}
Condition: ${h(d.f.condition || '-')}</blockquote>`);
  }, false);

  for (const [name, statuses] of Object.entries(GROUPS)) {
    commands[name] = group((ctx) => listing(ctx, `${name.toUpperCase()} DEALS`, all(ctx.chat.id).filter((d) => statuses.includes(d.status))));
  }

  const userDeals = async (ctx, args) => {
    const t = (await resolveTarget(ctx, args)).target || ctx.from;
    return { t, list: all(ctx.chat.id).filter((d) => is(d.buyer, t) || is(d.seller, t) || d.mm.id === t.id) };
  };
  commands.deals = group(async (ctx, args) => {
    const { t, list } = await userDeals(ctx, args);
    const count = (k) => list.filter((d) => GROUPS[k].includes(d.status)).length;
    await listing(ctx, `${h(t.first_name || t.username)}: completed ${count('completed')}, pending ${count('pending')}, active ${count('active')}`, list);
  });
  commands.pdeals = group(async (ctx, args) => {
    const { list } = await userDeals(ctx, args);
    await listing(ctx, 'UNFINISHED DEALS', list.filter((d) => !['completed', 'closed'].includes(d.status)));
  });

  bot.action(/^cf:(\d+)$/, async (ctx) => {
    const d = load(ctx.chat.id, Number(ctx.match[1]));
    if (!d || d.status !== 'confirm') return ctx.answerCbQuery('This form is no longer open.');
    // an outdated form (before /edit) must not confirm the new values
    if (dealOfMsg(ctx.chat.id, ctx.callbackQuery.message.message_id) !== d.no) return ctx.answerCbQuery('Old form.');
    const newest = q('SELECT MAX(msg_id) m FROM deal_msgs WHERE no = ? AND msg_id IN (SELECT value FROM json_each(?))').get(d.no, JSON.stringify(d.forms || [])).m;
    if (newest && ctx.callbackQuery.message.message_id < newest) return ctx.answerCbQuery('Old form, use the latest one.');
    if (ctx.from.id === d.mm.id) { await ctx.answerCbQuery('Confirmed by MM'); return confirmed(ctx, d); }
    const role = is(d.buyer, ctx.from) ? 'buyer' : is(d.seller, ctx.from) ? 'seller' : null;
    if (!role) return ctx.answerCbQuery('Only buyer, seller or MM can confirm.', { show_alert: true });
    if (d.ok[role]) return ctx.answerCbQuery('Already confirmed.');
    d.ok[role] = true; d[role].id = ctx.from.id; save(d);
    await ctx.answerCbQuery('Confirmed');
    if (d.ok.buyer && d.ok.seller) return confirmed(ctx, d);
    await say(ctx, d, `<blockquote>Deal <code>x${d.no}</code>: ${role} ${tag(d[role])} confirmed.</blockquote>`);
  });

  // track deal replies and read filled forms
  bot.on('text', async (ctx, next) => {
    const reply = ctx.message.reply_to_message;
    const no = reply && ctx.chat.type !== 'private' && dealOfMsg(ctx.chat.id, reply.message_id);
    const d = no && load(ctx.chat.id, no);
    if (d) {
      track(ctx.chat.id, ctx.message.message_id, no);
      if (d.status === 'form' && reply.message_id === d.formMsg && !/^[\/.!]/.test(ctx.message.text)) await fill(ctx, d, ctx.message.text);
    }
    return next();
  });

  return commands;
}

module.exports = { register };
