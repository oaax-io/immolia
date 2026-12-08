import { describe, expect, it } from "vitest";
import { parsePlanIntent, stripeTrialEndUnix } from "./plan-offer";

describe("plan-offer", () => {
  it("akzeptiert nur solo/team/business, Zyklus monthly|yearly", () => {
    expect(parsePlanIntent("team", "yearly")).toEqual({ plan: "team", cycle: "yearly" });
    expect(parsePlanIntent("solo", "monthly")).toEqual({ plan: "solo", cycle: "monthly" });
    expect(parsePlanIntent("enterprise", "yearly")).toBeNull();
    expect(parsePlanIntent("team", "weekly")).toEqual({ plan: "team", cycle: "monthly" });
  });
  it("erste Abbuchung erst nach laufender Testphase, sonst sofort", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    expect(stripeTrialEndUnix("2026-12-22T00:00:00Z", now)).toBe(Date.parse("2026-12-22T00:00:00Z") / 1000);
    expect(stripeTrialEndUnix("2026-12-01T00:00:00Z", now)).toBeNull();
    expect(stripeTrialEndUnix(null, now)).toBeNull();
  });
});
