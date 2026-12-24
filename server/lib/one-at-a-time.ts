const waiting = new Map<string, Promise<void>>();

/**
 * Waits until nobody else holds this key, then holds it until the returned function is called.
 * For work that spans a call to an outside service, where a database lock would be held too long.
 */
export async function takeTurn(key: string): Promise<() => void> {
  const previous = waiting.get(key);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const tail = (previous ?? Promise.resolve()).then(() => held);
  waiting.set(key, tail);
  void tail.then(() => { if (waiting.get(key) === tail) waiting.delete(key); });
  await previous;
  return release;
}
