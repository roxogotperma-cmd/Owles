// Run this ONCE on your own computer (not on Render):
//   npm install
//   npm run gen-session
// It will ask for your phone number + the login code Telegram sends you
// (and your 2FA password if you have one), then print a session string.
// Paste that string into Render's SESSION_STRING env var.
//
// Use a separate, non-important Telegram account for this if possible —
// this session is only used to look up whether a @username belongs to a
// user, bot, channel or group for the /links filter. It does not read or
// store any messages.

require('dotenv').config();
const input = require('input');
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');

(async () => {
  const apiId = parseInt(process.env.API_ID, 10);
  const apiHash = process.env.API_HASH;

  if (!apiId || !apiHash) {
    console.error('Set API_ID and API_HASH in your .env first (get them free at https://my.telegram.org).');
    process.exit(1);
  }

  const client = new TelegramClient(new StringSession(''), apiId, apiHash, { connectionRetries: 5 });

  await client.start({
    phoneNumber: async () => await input.text('Phone number (with country code): '),
    password: async () => await input.text('2FA password (leave blank if none): '),
    phoneCode: async () => await input.text('Login code sent to Telegram: '),
    onError: (err) => console.error(err)
  });

  console.log('\nLogin successful! Your SESSION_STRING is:\n');
  console.log(client.session.save());
  console.log('\nPaste this into your .env / Render environment variables as SESSION_STRING.\n');
  process.exit(0);
})();
