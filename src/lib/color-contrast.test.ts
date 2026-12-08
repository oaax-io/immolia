import { describe, expect, it } from "vitest";
import { contrastRatio, readableTextColor } from "./color-contrast";

describe("Immolia-Markenkontraste", () => {
  it("erfüllt WCAG AA für weissen Text auf Owl Night", () => {
    expect(contrastRatio("#062E28", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });

  it("erfüllt WCAG AA für Owl Night auf Mint", () => {
    expect(contrastRatio("#062E28", "#7AF5AE")).toBeGreaterThanOrEqual(4.5);
    expect(readableTextColor("#7AF5AE")).toBe("#062E28");
  });

  it("verwendet Mint nicht als Textfarbe auf Weiss", () => {
    expect(contrastRatio("#7AF5AE", "#FFFFFF")).toBeLessThan(4.5);
  });
});

describe("Mint Deep auf hellem Grund", () => {
  it("erfüllt WCAG AA auf Weiss und Paper", () => {
    expect(contrastRatio("#13804E", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#13804E", "#F3F7F5")).toBeGreaterThanOrEqual(4.5);
  });
});
