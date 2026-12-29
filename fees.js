// EDIT ME. Key = MM's Telegram username (without @, lowercase).
// slabs: [up to amount, flat fee]. Above the last slab, "percent" applies.
// THE NUMBERS BELOW ARE SAMPLES, NOT REAL RATES.
const sample = () => ({
  INR: { slabs: [[100, 5], [200, 10], [500, 15], [1000, 20]], percent: 2 },
  USD: { slabs: [[100, 1], [200, 2], [500, 5], [1000, 10]], percent: 2 }
});

const FEES = {
  xeny: sample(),
  owl: sample(),
  snag: sample()
};

function feeFor(mmUsername, amount, cur) {
  const table = FEES[String(mmUsername || '').toLowerCase()]?.[cur];
  if (!table) return null;
  const slab = table.slabs.find(([max]) => amount <= max);
  return slab ? slab[1] : Math.round(amount * table.percent) / 100;
}

module.exports = { FEES, feeFor };
