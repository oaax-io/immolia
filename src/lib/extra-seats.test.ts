import { describe, expect, it } from "vitest";
import { allowedUsers, EXTRA_USER_PRICE, minExtraSeats } from "./extra-seats";

describe("Zusatzbenutzer", () => {
  it("erlaubte Benutzer = Plan + Zusatzbenutzer", () => {
    expect(allowedUsers(5, 2)).toBe(7);
  });
  it("Reduktion nur bis zu den aktiven Benutzern", () => {
    expect(minExtraSeats(7, 5)).toBe(2);
    expect(minExtraSeats(3, 5)).toBe(0);
  });
  it("Jahrespreis = 12 × Monatspreis", () => {
    expect(Math.round(EXTRA_USER_PRICE.monthly * 12 * 100) / 100).toBe(EXTRA_USER_PRICE.yearly);
  });
});
