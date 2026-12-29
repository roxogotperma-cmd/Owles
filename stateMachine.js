// Keyed by userId. Each entry: { handler: async (ctx, text) => void }
const pending = new Map();

function setState(userId, handler) {
  pending.set(userId, { handler });
}
function clearState(userId) {
  pending.delete(userId);
}
function hasState(userId) {
  return pending.has(userId);
}
async function handle(ctx, text) {
  const state = pending.get(ctx.from.id);
  if (!state) return false;
  await state.handler(ctx, text);
  return true;
}

module.exports = { setState, clearState, hasState, handle };
