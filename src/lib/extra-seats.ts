/** Zusatzbenutzer: CHF 29.90 pro Monat bzw. 358.80 pro Jahr, in jedem Online-Plan. */
export const EXTRA_USER_PRICE = { monthly: 29.9, yearly: 358.8 } as const;
export const MAX_EXTRA_SEATS = 50;

/** Erlaubte Benutzer = Plan-Benutzer + Zusatzbenutzer. */
export function allowedUsers(planUsers: number, extraSeats: number): number {
  return planUsers + Math.max(0, extraSeats);
}

/** Reduzieren nur bis zur Zahl aktiv genutzter Benutzer. */
export function minExtraSeats(activeUsers: number, planUsers: number): number {
  return Math.max(0, activeUsers - planUsers);
}
