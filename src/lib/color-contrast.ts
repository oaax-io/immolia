function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = /^#([\da-f]{6})$/i.exec(hex.trim());
  if (!match?.[1]) throw new Error("Eine sechsstellige Hex-Farbe wird erwartet.");
  const value = match[1];
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

export function contrastRatio(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return ((values[0] ?? 0) + 0.05) / ((values[1] ?? 0) + 0.05);
}

/** Weiss oder Deep Forest Green – je nachdem, was auf der Fläche besser lesbar ist. */
export function readableTextColor(background: string): string {
  try {
    return contrastRatio(background, "#FFFFFF") >= contrastRatio(background, "#304C42")
      ? "#FFFFFF"
      : "#304C42";
  } catch {
    return "#FFFFFF";
  }
}
