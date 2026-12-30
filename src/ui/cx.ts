export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(" ");
export const count = (n: number): string => n.toLocaleString("en-AU");
export const percent = (p: number): string => `${Math.round(p * 100)}%`;
/** Two figures is all a long shot can bear: 1 in 110 million. */
function longShot(p: number): string {
  const n = Number((1 / p).toPrecision(2));
  for (const [size, name] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"]] as const) if (n >= size) return `1 in ${count(n / size)} ${name}`;
  return `1 in ${count(n)}`;
}
/** Small chances need the decimals, and tiny ones read better as odds. A real chance never shows as nothing. */
export function chanceText(p: number): string {
  if (p === 0) return "0%";
  if (p < 0.0001) return longShot(p);
  if (p >= 0.995 && p < 1) return `${Math.min(99.9, p * 100).toFixed(1)}%`;
  return p >= 0.1 ? percent(p) : `${(p * 100).toFixed(p < 0.01 ? 2 : 1)}%`;
}
