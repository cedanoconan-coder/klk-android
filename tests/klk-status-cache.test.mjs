import test from "node:test";
import assert from "node:assert/strict";
import {createStatusCache} from "../klk-status-cache.mjs";

function fixture() {
  const files = new Map();
  let user = {uid: "viewer"}, requests = 0;
  const env = {
    URL, clearTimeout,
    setTimeout(fn, ms) {
      const timer = setTimeout(fn, ms);
      timer.unref();
      return timer;
    },
    location: {href: "https://example.org/klk/"},
    navigator: {onLine: true},
    fetch: async () => {
      requests++;
      return new Response(new Uint8Array([1, 2, 3]), {headers: {"content-type": "video/mp4"}});
    },
    caches: {
      async open(name) {
        if (!files.has(name)) files.set(name, new Map());
        const store = files.get(name);
        return {
          match: async key => store.get(key)?.clone(),
          put: async (key, value) => store.set(key, value.clone()),
          delete: async key => store.delete(key),
          keys: async () => [...store.keys()]
        };
      },
      delete: async name => files.delete(name)
    }
  };
  let expires = Date.now() + 60000;
  const item = {uid: "author", id: "story", expiresAt: {toMillis: () => expires}};
  const args = {item, path: "statuses/author/video.mp4", authorize: async () => "https://cdn.example.org/video"};
  return {
    args, env, open: () => createStatusCache(env, () => user), requests: () => requests, files,
    changeUser: uid => {user = {uid};}, expire: () => {expires = Date.now() - 1;}
  };
}

test("authorized media is reused offline after reload and scoped to a viewer", async () => {
  const f = fixture();
  const cache = f.open();
  const url = await cache.resolve(f.args);
  assert.match(url, /^blob:/);
  assert.equal(await cache.resolve(f.args), url);
  assert.equal(f.requests(), 1);

  f.env.navigator.onLine = false;
  const reloaded = f.open();
  assert.match(await reloaded.resolve({...f.args, authorize: () => assert.fail("offline authorization request")}), /^blob:/);
  f.changeUser("other");
  assert.equal(await reloaded.resolve(f.args), "");
  f.changeUser("viewer");
  f.expire();
  assert.equal(await reloaded.resolve(f.args), "");
  await cache.clear("viewer");
  await reloaded.clear("other");
  assert.equal(f.files.size, 0);
});

test("restricted states skip persistence and online denial removes a local copy", async () => {
  const f = fixture(), cache = f.open();
  assert.equal(await cache.resolve({...f.args, item: {...f.args.item, klkRestricted: true}}), await f.args.authorize());
  assert.equal(f.requests(), 0);

  await cache.resolve(f.args);
  const deny = async () => {throw Object.assign(new Error("denied"), {status: 403});};
  await assert.rejects(cache.resolve({...f.args, authorize: deny}), /denied/);
  f.env.navigator.onLine = false;
  assert.equal(await cache.resolve(f.args), "");
});
