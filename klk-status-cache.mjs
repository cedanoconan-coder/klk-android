import {readExportBytes} from "./klk-media-folders.mjs?v=2";

const PREFIX = "klk-offline-status-v1-";
const FILE_LIMIT = 20 * 1024 * 1024;
const STORE_LIMIT = 64 * 1024 * 1024;
const LIMIT = 48;
const MIME = /^(?:image\/(?:jpeg|png|webp|gif|avif)|video\/[\w.+-]+|audio\/[\w.+-]+)$/i;

export function createStatusCache(env, currentUser) {
  const urls = new Map();
  const pending = new Map();
  let queue = Promise.resolve();
  let generation = 0;

  function storage(operation) {
    const task = queue.then(operation).catch(() => null);
    queue = task;
    return task;
  }

  function release(id) {
    const entry = urls.get(id);
    if (!entry) return;
    env.clearTimeout(entry.timer);
    env.URL.revokeObjectURL(entry.url);
    urls.delete(id);
  }

  async function trim(store) {
    const entries = [];
    let total = 0;
    for (const key of await store.keys()) {
      const response = await store.match(key);
      const until = Number(response?.headers.get("x-klk-until"));
      const size = Number(response?.headers.get("x-klk-size"));
      if (!Number.isFinite(until) || until <= Date.now() ||
          !Number.isSafeInteger(size) || size < 1 || size > FILE_LIMIT) {
        await store.delete(key);
        continue;
      }
      entries.push({key, until, size});
      total += size;
    }
    entries.sort((left, right) => left.until - right.until);
    while (entries.length > LIMIT || total > STORE_LIMIT) {
      const oldest = entries.shift();
      await store.delete(oldest.key);
      total -= oldest.size;
    }
  }

  function prune(uid) {
    return storage(async () => {
      const name = PREFIX + encodeURIComponent(uid);
      if (await env.caches?.has?.(name)) await trim(await env.caches.open(name));
    });
  }

  function clear(uid) {
    generation++;
    for (const id of urls.keys()) release(id);
    pending.clear();
    if (uid) return storage(() => env.caches?.delete(PREFIX + encodeURIComponent(uid)));
  }

  async function resolve({item, path, force = false, authorize}) {
    const user = currentUser();
    const epoch = generation;
    const expires = item.expiresAt?.toMillis?.();
    const current = () => !!user && currentUser() === user && generation === epoch && expires > Date.now();
    if (!current()) return "";
    const offline = env.navigator.onLine === false;
    if (item.klkRestricted && offline) return "";
    // Restricted states depend on a fresh server-side audience check.
    if (item.klkRestricted || !env.caches || !path?.startsWith("statuses/" + item.uid + "/")) {
      const url = await authorize();
      return current() ? url : "";
    }

    const id = JSON.stringify([user.uid, item.id, path]);
    const key = new env.URL("./__klk_local_status__/" + encodeURIComponent(id), env.location.href).href;
    const storeName = PREFIX + encodeURIComponent(user.uid);
    let signed = "";
    if (!offline) {
      try {
        signed = await authorize();
      } catch (error) {
        if (error?.status === 403 && current()) {
          generation++;
          pending.clear();
          release(id);
          await storage(async () => (await env.caches.open(storeName)).delete(key));
        }
        throw error;
      }
      if (!signed || !current()) return "";
    }

    const inFlight = pending.get(id);
    if (inFlight && !force) {
      const url = await inFlight;
      return current() ? url : "";
    }
    const task = (async () => {
      let blob;
      if (!force || offline) {
        const existing = urls.get(id);
        if (existing && current()) return existing.url;
        blob = await storage(async () => {
          if (!current()) return null;
          const store = await env.caches.open(storeName);
          const entry = await store.match(key);
          if (!entry) return null;
          const until = Number(entry.headers.get("x-klk-until"));
          const size = Number(entry.headers.get("x-klk-size"));
          if (until <= Date.now() || until !== expires || !MIME.test(entry.headers.get("content-type") || "") ||
              !Number.isSafeInteger(size) || size < 1 || size > FILE_LIMIT) {
            await store.delete(key);
            return null;
          }
          const saved = await entry.blob();
          return saved.size === size ? saved : null;
        });
      }
      if (!current()) return "";
      if (!blob) {
        if (!signed || env.navigator.connection?.saveData || pending.size >= 3) return signed;
        try {
          const {bytes, mime} = await readExportBytes(env, signed, current, FILE_LIMIT, 3500);
          if (!current()) return "";
          if (!MIME.test(mime)) return signed;
          blob = new Blob([bytes], {type: mime});
          void storage(async () => {
            if (!current()) return;
            const store = await env.caches.open(storeName);
            if (!current()) return;
            await store.put(key, new Response(blob, {headers: {
              "content-type": mime, "x-klk-until": String(expires), "x-klk-size": String(blob.size)
            }}));
            await trim(store);
          });
        } catch {
          return current() ? signed : "";
        }
      }
      if (!current()) return "";
      // Each consumer can keep playing while subsequent loads reuse this URL.
      const existing = urls.get(id);
      if (existing) return force && !offline ? signed : existing.url;
      if (urls.size >= LIMIT || [...urls.values()].reduce((total, entry) => total + entry.size, 0) + blob.size > STORE_LIMIT) return signed;
      const url = env.URL.createObjectURL(blob);
      const timer = env.setTimeout(() => {
        release(id);
        void storage(async () => (await env.caches.open(storeName)).delete(key));
      }, Math.min(expires - Date.now(), 2147483647));
      urls.set(id, {url, timer, size: blob.size});
      return url;
    })();
    pending.set(id, task);
    try {
      const url = await task;
      return current() ? url : "";
    } finally {
      if (pending.get(id) === task) pending.delete(id);
    }
  }

  return {resolve, clear, prune};
}
