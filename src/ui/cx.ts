export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(" ");
export const count = (n: number): string => n.toLocaleString("en-AU");
export const percent = (p: number): string => `${Math.round(p * 100)}%`;
/** Small chances need the decimals. */
export const chanceText = (p: number): string => (p >= 0.995 && p < 1 ? "over 99%" : p >= 0.1 ? percent(p) : `${(p * 100).toFixed(p < 0.01 ? 2 : 1)}%`);
