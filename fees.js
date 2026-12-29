// [limit, fee]: limit tak ye flat fee, aakhri limit ke baad percent
const same = (slabs, percent) => ({
  INR: { slabs, percent },
  USD: { slabs, percent }
});

const snagFees = same([[199.99, 10], [399.99, 15], [799.99, 20], [1499.99, 30]], 2);

const FEES = {
  owlogu: same([[499.99, 10], [999.99, 20]], 1),
  snaggu: snagFees,
  xenyy: snagFees
};

function feeFor(mmUsername, amount, cur) {
  const table = FEES[String(mmUsername || '').toLowerCase()]?.[cur];
  if (!table) return null;
  const slab = table.slabs.find(([max]) => amount <= max);
  return slab ? slab[1] : Math.round(amount * table.percent) / 100;
}

module.exports = { FEES, feeFor };
