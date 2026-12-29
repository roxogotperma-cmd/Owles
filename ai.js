// Fallback extraction when the regex parser misses fields: Gemini first, then Grok.
const PROMPT = 'Extract escrow deal fields from the text. Reply with JSON only, keys: amt, about, time, condition, buyer, seller. Use "" if absent, never guess. buyer and seller must be copied exactly (@username, numeric ID or name). Text:\n';

async function post(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function extract(text, errors = []) {
  const { GEMINI_API_KEY: g, GROK_API_KEY: x } = process.env;
  const providers = [];
  if (!g && !x) errors.push('GEMINI_API_KEY and GROK_API_KEY are not set');
  if (g) providers.push(async () => {
    const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { 'x-goog-api-key': g }, { contents: [{ parts: [{ text: PROMPT + text }] }] });
    return j.candidates[0].content.parts.map((p) => p.text || '').join('');
  });
  if (x) providers.push(async () => {
    const j = await post('https://api.x.ai/v1/chat/completions', { Authorization: `Bearer ${x}` },
      { model: process.env.GROK_MODEL || 'grok-4.7', messages: [{ role: 'user', content: PROMPT + text }] });
    return j.choices[0].message.content;
  });
  for (const run of providers) {
    try { return JSON.parse((await run()).match(/\{[\s\S]*\}/)[0]); }
    catch (e) { console.error('[ai]', e.message); errors.push(e.message); }
  }
  return {};
}

module.exports = { extract };
