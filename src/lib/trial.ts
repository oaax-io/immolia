/** Verbleibende Testtage (aufgerundet, nie negativ). */
export function trialDaysLeft(trialEnd: string | Date, now: Date) {
  const ms = new Date(trialEnd).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}
