export const reservedPayouts = payouts => payouts.reduce((total, payout) => total + payout.amount, 0);

export function remittable(proof) {
  return proof.totals.available - reservedPayouts(proof.pendingPayouts ?? []);
}
