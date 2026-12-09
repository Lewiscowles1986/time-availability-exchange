/** Colour helpers for availability-type tints. Pure and browser-safe. */

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parse a 3- or 6-digit hex colour into [r, g, b]; null when unparseable. */
export function parseHex(hex: string): [number, number, number] | null {
  const raw = HEX.exec(hex.trim())?.[1];
  if (!raw) return null;
  const h =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

const toHex = (n: number) => Math.round(n).toString(16).padStart(2, "0");

/**
 * Mix a colour towards white: amount 0 returns it unchanged, 1 returns white.
 * Used for the unfilled remainder of a budget bar.
 */
export function tint(hex: string, amount: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const a = Math.min(1, Math.max(0, Number.isFinite(amount) ? amount : 0));
  return `#${rgb.map((c) => toHex(c + (255 - c) * a)).join("")}`;
}

/** A colour as an rgba() string at the given alpha; falls back to the input. */
export function alpha(hex: string, a: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.min(1, Math.max(0, a))})`;
}
