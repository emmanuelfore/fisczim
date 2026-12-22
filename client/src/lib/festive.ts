/**
 * The Christmas decorations show from 1 December to 2 January on the device's own clock,
 * then disappear by themselves. They are decoration only and never affect a feature.
 */
export function isFestiveSeason(now: Date = new Date()): boolean {
  const month = now.getMonth();
  return month === 11 || (month === 0 && now.getDate() <= 2);
}
