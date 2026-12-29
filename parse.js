/**
 * Parses a single token like "1m", "3h", "2d", "1w", "perma"/"perm".
 * Returns: 0 for permanent, N (seconds) for a duration, or undefined if the
 * token isn't a duration at all (so caller treats it as part of the reason).
 */
function parseDurationToken(token) {
  if (!token) return undefined;
  const t = token.toLowerCase();
  if (t === 'perma' || t === 'perm' || t === 'permanent') return 0;
  const m = t.match(/^(\d+)(m|h|d|w)$/);
  if (!m) return undefined;
  const n = parseInt(m[1], 10);
  const mult = { m: 60, h: 3600, d: 86400, w: 604800 }[m[2]];
  return n * mult;
}

/**
 * Splits the remainder of a command (after the target) into { duration, reason }.
 * - No duration token given at all -> duration = null (means: permanent, whole text is reason)
 * - "perma"/"perm" -> duration = 0 (permanent)
 * - "1m" / "3h" / "2d" / "1w" -> duration = seconds, rest is reason
 */
function parseDurationReason(rest) {
  const text = (rest || '').trim();
  if (!text) return { duration: null, reason: '' };
  const parts = text.split(/\s+/);
  const d = parseDurationToken(parts[0]);
  if (d === undefined) {
    return { duration: null, reason: text };
  }
  return { duration: d, reason: parts.slice(1).join(' ') };
}

function untilDateFromDuration(duration) {
  // null or 0 => permanent => Telegram wants until_date = 0
  if (duration === null || duration === 0) return 0;
  return Math.floor(Date.now() / 1000) + duration;
}

function humanizeDuration(duration) {
  if (duration === null || duration === 0) return 'Permanent';
  if (duration % 604800 === 0) return `${duration / 604800}w`;
  if (duration % 86400 === 0) return `${duration / 86400}d`;
  if (duration % 3600 === 0) return `${duration / 3600}h`;
  if (duration % 60 === 0) return `${duration / 60}m`;
  return `${duration}s`;
}

function htmlEscape(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

module.exports = { parseDurationToken, parseDurationReason, untilDateFromDuration, humanizeDuration, htmlEscape };
