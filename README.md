# Group Manager Bot

## 1. BotFather se bot banao
`/newbot` → naam/username do → token milega. Ye tumhara `BOT_TOKEN`.

## 2. Backup channel banao
- Ek **private channel** banao (sirf backups ke liye).
- Bot ko usme **admin** banao (Post messages + Pin messages permission ke saath).
- Channel ki numeric ID lo (koi bhi "get chat id" bot se, format `-100xxxxxxxxxx`). Ye `BACKUP_CHANNEL_ID`.

## 3. Repo GitHub pe daalo
Ye sab files ek repo mein push karo (root mein `index.js`, `package.json` hone chahiye).

## 4. Render pe deploy
- Render dashboard → **New → Web Service** → apna GitHub repo select karo.
- Build command: `npm install`
- Start command: `npm start`
- Instance type: tumhara 512MB wala plan chalega.
- Environment variables (Settings → Environment) mein daalo:
  - `BOT_TOKEN`
  - `OWNER_ID` (tumhari apni Telegram numeric ID)
  - `BACKUP_CHANNEL_ID`
  - `PORT` → Render khud set kar deta hai, chhod do ya `10000` rakho
  - `API_ID`, `API_HASH`, `SESSION_STRING` → step 5 dekho (optional but recommended)

## 5. Accurate /links filter ke liye (ek baar, apne computer pe)
Ye step **optional** hai — iske bina bhi bot chalega (naam "_bot" se end hone pe guess karega), par is step se bot/channel/group @mentions 100% sahi pakdega.

```
git clone <tumhara repo>
cd gc-manager-bot
npm install
cp .env.example .env
```
`.env` mein `API_ID` aur `API_HASH` daalo (free: https://my.telegram.org → API Development Tools), phir:
```
npm run gen-session
```
Phone number + login code dalo (OTP), end mein ek **session string** print hogi — usko Render ke `SESSION_STRING` env var mein paste kar do.

## 6. Bot ko apne group mein add karo
- Group mein bot ko **admin** banao (Delete messages, Ban/Restrict users, Pin messages permissions do).
- Bas, commands kaam karne lagenge.

## Commands (har ek `/` aur `.` dono se chalega)

| Command | Kaam |
|---|---|
| `/ban [@user/id/reply] [1m/3h/perma] [reason]` | Ban + unban button + appeal button |
| `/mute [@user/id/reply] [1m/3h/perma] [reason]` | Mute + unmute button + appeal button |
| `/kick` | Remove kar dega (ban nahi) |
| `/kickme` | Khud ko group se nikalo |
| `/gban` / `/ungban` | Global ban — har group se auto-ban (owner/admin) |
| `/promote` / `/demote` | Admin banao/hatao |
| `/lockall` / `/unlockall` | Pura group lock/unlock |
| `/forcejoin @channel` / `/forcejoin off` | **Group owner only** |
| `/links on` / `/links off` | off = links/@mentions turant delete |
| `/id` / `/id @user` | ID dikhao |
| `/rep (msg link) text` | Us message ko reply karo |
| `/bdc` | Broadcast (All Users / Targeted) — owner only |
| `/stats` | Usage stats — admin/owner |
| `/botban` / `/botunban` / `/remove` | Bot-access ban / data remove — owner only |
| `/approve` / `/unapprove` | Exempts a user from the links filter, force-join and antiflood in this group |
| `/warn` / `/dwarn` | Warns a user (dwarn also deletes their message). Auto-bans after the warn limit |
| `/warncount N` / `/resetwarn` | Sets how many warnings trigger a ban / clears a user's warnings |
| `/filter keyword` (as a reply) | Saves that message as an auto-reply for "keyword" |
| `/filters` / `/stopfilter keyword` | Lists / removes saved filters |
| `/welcome text` | Sets the welcome message (use `{mention}` to tag the new member) |
| `/antiflood N` / `/antiflood off` | Mutes a user for 1h after N consecutive messages |
| `/mybots` | Owner-only: lists your clone bots, view details, terminate |
| `/createbot` | Apna khud ka clone bot banao (DM mein) |
| `/start` | DM panel |

## Adding a new feature
Create a new file (e.g. `polls.js`) that exports `register(bot)`, then add two lines in `botFactory.js`: a `require` near the top and a `register()` call where the others are. No other file needs to change.

## Adding a new premium emoji
Just add a line in `emoji.js` — nothing else needs to change.

## How bot creation + approval works now
1. Anyone can run `/createbot` in the **main bot's** DM and go through the wizard (name, username, token, owner ID).
2. The request is sent to the configured `OWNER_ID` with Approve/Reject buttons — nothing goes live until approved.
3. Once approved, the clone launches automatically and stays running across restarts.
4. The owner can manage all clones anytime via `/mybots` in the main bot's DM (view details, terminate).

## Owner override in groups
Both the master (`OWNER_ID`) and a clone's own registered owner can use admin commands (ban/mute/etc.) in any group that bot is in, even if they aren't a real Telegram admin there.
