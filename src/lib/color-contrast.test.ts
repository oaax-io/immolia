import { describe, expect, it } from "vitest";
import { contrastRatio, readableTextColor } from "./color-contrast";

describe("Immolia-Markenkontraste", () => {
  it("erfüllt WCAG AA für weissen Text auf Deep Forest Green", () => {
    expect(contrastRatio("#304C42", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });

  it("erfüllt WCAG AA für Deep Forest Green auf Mint Green", () => {
    expect(contrastRatio("#304C42", "#C1F5C6")).toBeGreaterThanOrEqual(4.5);
    expect(readableTextColor("#C1F5C6")).toBe("#304C42");
  });

  it("verwendet Mint Green nicht als Textfarbe auf Weiss", () => {
    expect(contrastRatio("#C1F5C6", "#FFFFFF")).toBeLessThan(4.5);
  });
});
