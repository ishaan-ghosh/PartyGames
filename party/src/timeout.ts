/** How long a room waits for the deck library before it gives up on a Start (spec §4). */
export const CONTENT_TIMEOUT_MS = 5_000;

/**
 * Rejects after `ms` if `p` hasn't settled. The timer is cleared as soon as `p` settles, so a fast
 * answer leaves nothing behind. While it runs, the timer also keeps a Durable Object from hibernating.
 */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
