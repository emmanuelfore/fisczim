import { useEffect, useState } from "react";

/**
 * The Christmas decorations show from 1 December and are gone when 28 December begins,
 * on the device's own clock. They are decoration only and never affect a feature.
 */
export function isFestiveSeason(now: Date = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() < 28;
}

/** Milliseconds until the decorations next need checking: the coming midnight. */
export function msUntilMidnight(now: Date = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime() + 1000;
}

/** Follows the season on screens that stay open for days, such as a till. */
export function useFestiveSeason(): boolean {
  const [isFestive, setIsFestive] = useState(() => isFestiveSeason());
  useEffect(() => {
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      setIsFestive(isFestiveSeason());
      timer = window.setTimeout(check, msUntilMidnight());
    };
    check();
    // A device that slept through midnight catches up when it is used again.
    window.addEventListener("focus", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
    };
  }, []);
  return isFestive;
}
