/**
 * Keeps public lists that are slow to build, so most visitors do not wait for the database.
 * Everything is forgotten as soon as something is changed through this API. An older copy is
 * still sent at once, but is replaced in the background, which covers changes made directly
 * in the database.
 */
const FRESH_FOR = 30_000;
const KEEP_FOR = 30 * 60_000;
const MOST = 12;

type Entry = { data: unknown; at: number };
const kept = new Map<string, Entry>();
const reading = new Map<string, Promise<unknown>>();
let revision = 0;

export function forgetPublicLists() {
  revision++;
  kept.clear();
  reading.clear();
}

/** The result is shared between requests, so callers must not change it. */
export function remembered<T>(key: string, read: () => Promise<T>, now = Date.now): Promise<T> {
  const found = kept.get(key);
  const age = found ? now() - found.at : Infinity;
  if (found && age < FRESH_FOR) return Promise.resolve(found.data as T);

  let running = reading.get(key) as Promise<T> | undefined;
  if (!running) {
    const started = revision;
    running = read().then(data => {
      // Something changed while this was being read, so it may already be out of date.
      if (started === revision) {
        kept.delete(key);
        kept.set(key, { data, at: now() });
        while (kept.size > MOST) kept.delete(kept.keys().next().value!);
      }
      return data;
    }).finally(() => { if (reading.get(key) === running) reading.delete(key); });
    reading.set(key, running);
  }
  if (found && age < KEEP_FOR) {
    running.catch(() => { /* The older copy was already sent. The next visitor tries again. */ });
    return Promise.resolve(found.data as T);
  }
  return running;
}

// These never affect what is listed.
const UNRELATED = /\/views\/?$|\/cart(\/|$)|\/auth\/(login|refresh|logout|google)\/?$/;
export function forgetAfterChanges(req: any, res: any, next: () => void) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !UNRELATED.test(req.path)) {
    // Even a failed request can have changed something before it stopped.
    res.on('finish', forgetPublicLists);
    res.on('close', forgetPublicLists);
  }
  next();
}
