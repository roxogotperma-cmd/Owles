// ========= PREMIUM EMOJI MAP =========
// Normal emoji -> premium custom_emoji_id.
// Used ONLY if the bot owner (the account that created the bot via BotFather)
// has Telegram Premium. Otherwise Telegram silently shows the plain emoji
// instead, so nothing breaks either way.
//
// To add a new one later: just add a line below, no other file needs to change.
const MAP = {
  '✅': '6105072282122590595',
  '❌': '6105179944067798549',
  '⚠️': '5447644880824181073',
  '🚫': '6303267288913027285',
  '👥': '5902335789798265487',
  '👤': '6104820463895057992',
  '⚙️': '5902432207519093015',
  '🚀': '6041705726206808304',
  '🔗': '5271604874419647061',
  '🏆': '5893376775781617954',
  '👑': '5217822164362739968',
  '📝': '5395444784611480792',
  '🤥': '6032677546036825204',
  '📖': '5222444124698853913',
  '🔎': '5258274739041883702',
  '💀': '5402569791758150517',
  '🎌': '5460755126761312667',
  '🔞': '6107273096379504177',
  '🩺': '5397916757333654639',
  '🛡️': '5251203410396458957',
  '👮': '5400113268033338718',
  '👇': '5406745015365943482',
  '🏷️': '5391034312759980875',
  '🔒': '6303333770711804068',
  '🔓': '6303333770711804068',
  '🔤': '5235588635885054955',
  '🕵️': '5454371323595744068',
  '🤖': '6303282759385228425',
  '⏳': '6305313621786239459',
  '💬': '5989971281758394805',
  '📢': '6305566543820365707',
  '🎮': '6302861998619106888',
  '🤠': '5458392147424205227',
  '👋': '5058001088339249125',
  '🔊': '5388632425314140043',
  '🔇': '5870594267788873635',
  '🎭': '5870565302529430606',
  '🧮': '5258039825805624495',
  '⏸️': '5359543311897998264',
  '✖️': '6105179944067798549',
  '🏠': '6302944912962756665',
  '🗳️': '5240241223632954241',
  '♻️': '5809764255133605491',
  '🚷': '6303267288913027285',
  '📅': '5413879192267805083',
  '📊': '5231200819986047254',
  '🌍': '5447410659077661506',
  '🤝': '5989882242791381239',
  '✨': '5222108309795908493',
  '🛑': '5240241223632954241',
  '⬅️': '5985574171550160682',
  '⏱️': '6305313621786239459',
  '🔪': '6032606365543829065',
  '🔨': '6305197657669247470',
  '📨': '6307618683489360067',
  '💘': '6302921239103022054',
  '🎯': '5893048571560726748',
  '💡': '5422439311196834318',
  '🏛️': '6303220568258782465',
  '▶️': '5348125953090403204',
  '🧩': '5292226786229236118',
  '🔫': '6104899409688925250',
  '👢': '5058001088339249125',
  '🗑️': '5904542823167824187',
  '🍀': '5893402730268987918',
  '🏳️‍🌈': '5409109841538994759',
  '🗓️': '5413879192267805083',
  '🥇': '4978994451964757181',
  '🥈': '5447203607294265305',
  '🥉': '5453902265922376865',
  '🔄': '5402186569006210455',
  '🏁': '6104794084205925773',
  '🚨': '5395695537687123235',
  '⏭️': '5258500422393415126',
  '🆔': '5386367538735104399',
  '🎉': '5461151367559141950'
};

/**
 * For MESSAGE BODIES only (parse_mode: 'HTML'). Returns a <tg-emoji> tag
 * if we have a premium id for this emoji, otherwise just the plain emoji.
 */
function e(char) {
  const id = MAP[char];
  if (id) return `<tg-emoji emoji-id="${id}">${char}</tg-emoji>`;
  return char;
}

/**
 * Returns the premium emoji id for a char, or undefined.
 * Inline keyboard buttons do NOT support any markup/entities in their
 * "text" field - Telegram shows it as literal characters. The ONLY way
 * to put a custom emoji on a button is the separate icon_custom_emoji_id
 * field. Use this with buildButton() below, never e() in button text.
 */
function iconId(char) {
  return MAP[char] || undefined;
}

/**
 * Builds a safe inline keyboard button.
 * If a premium icon is available, it goes ONLY in icon_custom_emoji_id and
 * the text is just the label (Telegram prepends the icon automatically -
 * putting the plain emoji in the text too would show it twice).
 * If no premium icon is available, the plain emoji is prefixed in the text
 * instead, so the button still looks right without Premium.
 */
function buildButton(char, label, rest) {
  const icon = iconId(char);
  const btn = Object.assign({ text: icon ? label : `${char} ${label}` }, rest);
  if (icon) btn.icon_custom_emoji_id = icon;
  return btn;
}

module.exports = { MAP, e, iconId, buildButton };
