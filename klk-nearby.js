(function (global) {
  "use strict";

  const PROTOCOL = "klk-offline-v1";
  const LIMIT = 500;
  let uid = "";
  let listenersReady = false;
  let plugin = null;
  const endpoints = new Set();
  const endpointOwners = new Map();
  let retryTimer = null;

  const key = (kind, owner = uid) => `klk-nearby-${kind}-v1:${owner}`;
  function read(kind, owner) {
    try {
      const value = JSON.parse(global.localStorage.getItem(key(kind, owner)) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  }
  function write(kind, items, owner) {
    try { global.localStorage.setItem(key(kind, owner), JSON.stringify(items.slice(-LIMIT))); return true; }
    catch (error) { console.warn("No se pudo guardar la cola local de KLK Puente:", error); return false; }
  }
  function activePlugin() {
    if (!global.Capacitor || typeof global.Capacitor.registerPlugin !== "function") return null;
    if (!plugin) plugin = global.KlkNearby || global.Capacitor.registerPlugin("KlkNearby");
    return plugin;
  }
  function emit(name, detail) { global.dispatchEvent(new CustomEvent(name, { detail })); }

  async function isKnownConversationOrContact(conversationId, userUid, peerUid) {
    try {
      if (global.db) {
        const conversation = await global.db.collection("conversations").doc(conversationId).get({ source: "cache" });
        const members = conversation.exists && conversation.data().members;
        if (Array.isArray(members) && members.includes(userUid) && members.includes(peerUid)) return true;
      }
    } catch (_) { }
    return typeof global.klkIsAcceptedContact === "function" && global.klkIsAcceptedContact(peerUid) === true;
  }

  function queueMessage(message) {
    if (!message || !uid || !message.messageId || !message.conversationId || !message.toUid) return false;
    const items = read("outbox");
    if (!items.some(item => item.messageId === message.messageId)) items.push(message);
    const saved = write("outbox", items);
    if (saved) {
      emit("klk:nearby-outbox", { conversationId: message.conversationId, messageId: message.messageId });
      void flushAll();
    }
    return saved;
  }

  function removeOutbox(messageId, owner = uid) {
    if (!owner || !messageId) return;
    write("outbox", read("outbox", owner).filter(item => item.messageId !== messageId), owner);
    emit("klk:nearby-outbox", { messageId });
  }

  function getInbox(conversationId) {
    const now = Date.now(), inbox = read("inbox");
    const valid = inbox.filter(item => !item.expiresAtMs || item.expiresAtMs > now);
    if (valid.length !== inbox.length) write("inbox", valid);
    return valid.filter(item => item.conversationId === conversationId);
  }

  function getOutbox(conversationId, serverIds = []) {
    const now = Date.now(), known = new Set(serverIds);
    return read("outbox")
      .filter(item => item.conversationId === conversationId && !known.has(item.messageId))
      .filter(item => !Number.isFinite(item.message?.expiresAtMs) || item.message.expiresAtMs > now)
      .map(item => ({
        messageId: item.messageId, conversationId: item.conversationId,
        fromUid: item.fromUid, toUid: item.toUid,
        delivered: item.delivered === true, ...(item.message || {})
      }));
  }

  function removeInbox(conversationId, messageId) {
    if (!uid || !conversationId || !messageId) return;
    write("inbox", read("inbox").filter(item => !(item.conversationId === conversationId && item.messageId === messageId)));
  }

  async function sendPacket(endpointId, packet) {
    const api = activePlugin();
    if (!api || !endpointId) return false;
    try {
      await api.send({ endpointId, data: JSON.stringify(packet) });
      return true;
    } catch (_) { return false; }
  }

  async function flushEndpoint(endpointId) {
    const peerUid = endpointOwners.get(endpointId);
    if (!peerUid) return;
    const batch = read("outbox").filter(item => item.toUid === peerUid && item.delivered !== true);
    for (const item of batch) {
      await sendPacket(endpointId, { protocol: PROTOCOL, kind: "message", ...item });
    }
  }

  async function identifyEndpoint(endpointId) {
    if (!endpointId || !uid) return;
    await sendPacket(endpointId, { protocol: PROTOCOL, kind: "hello", fromUid: uid });
  }

  async function flushAll() {
    for (const endpointId of endpoints) await flushEndpoint(endpointId);
  }

  async function handleAck(packet) {
    if (endpointOwners.get(packet.endpointId) !== packet.fromUid) return;
    const sent = read("outbox").find(item => item.messageId === packet.messageId);
    if (sent && sent.toUid === packet.fromUid && sent.conversationId === packet.conversationId) {
      const outbox = read("outbox");
      const index = outbox.findIndex(item => item.messageId === packet.messageId);
      if (index >= 0 && outbox[index].delivered !== true) {
        outbox[index] = { ...outbox[index], delivered: true, deliveredAtMs: Date.now() };
        write("outbox", outbox);
      }
      emit("klk:nearby-delivered", { conversationId: packet.conversationId, messageId: packet.messageId });
    }
  }

  async function handleMessage(endpointId, packet) {
    const appAuth = global.auth, appDb = global.db;
    const user = appAuth && appAuth.currentUser;
    if (!user || !appDb || packet.toUid !== user.uid || packet.fromUid === user.uid) return;
    if (endpointOwners.get(endpointId) !== packet.fromUid) return;
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(packet.messageId || "")) return;
    if (!/^[A-Za-z0-9_-]{1,128}__[A-Za-z0-9_-]{1,128}$/.test(packet.conversationId || "")) return;
    if ([packet.fromUid, packet.toUid].sort().join("__") !== packet.conversationId) return;
    const source = packet.message;
    if (!source || source.type !== "text" || typeof source.text !== "string" || !source.text.trim() || source.text.length > 2000 || source.uid !== packet.fromUid) return;
    if (!Number.isFinite(source.createdAtMs)) return;
    if (global.klkIsBlockedUser && global.klkIsBlockedUser(packet.fromUid)) return;

    // Prefer the locally cached conversation, then fall back to the already
    // accepted contact list when Firestore has no cached conversation document.
    if (!await isKnownConversationOrContact(packet.conversationId, user.uid, packet.fromUid)) return;

    const inbox = read("inbox");
    const existed = inbox.some(item => item.messageId === packet.messageId);
    if (!existed) {
      const entry = {
        messageId: packet.messageId,
        conversationId: packet.conversationId,
        fromUid: packet.fromUid,
        toUid: packet.toUid,
        type: "text",
        text: source.text,
        displayName: typeof source.displayName === "string" ? source.displayName.slice(0, 100) : "Contacto",
        createdAtMs: source.createdAtMs,
        ...(source.replyTo && typeof source.replyTo === "object" ? { replyTo: source.replyTo } : {}),
        ...(Number.isFinite(source.expiresAtMs) ? { expiresAtMs: source.expiresAtMs } : {})
      };
      if (!write("inbox", [...inbox, entry])) return;
      emit("klk:nearby-message", { conversationId: packet.conversationId, messageId: packet.messageId });
    }
    // The sender keeps retrying until this durable local inbox acknowledges it.
    await sendPacket(endpointId, {
      protocol: PROTOCOL,
      kind: "ack",
      messageId: packet.messageId,
      conversationId: packet.conversationId,
      fromUid: user.uid,
      toUid: packet.fromUid
    });
  }

  async function handlePayload(event) {
    let packet;
    try { packet = JSON.parse(event && event.data || ""); } catch (_) { return; }
    if (!packet || packet.protocol !== PROTOCOL) return;
    if (packet.kind === "hello") {
      const user = global.auth && global.auth.currentUser;
      const peerUid = packet.fromUid;
      if (!user || !peerUid || peerUid === user.uid || (global.klkIsBlockedUser && global.klkIsBlockedUser(peerUid))) return;
      const conversationId = [user.uid, peerUid].sort().join("__");
      if (!await isKnownConversationOrContact(conversationId, user.uid, peerUid)) return;
      endpointOwners.set(event.endpointId, peerUid);
      void flushEndpoint(event.endpointId);
      return;
    }
    if (packet.kind === "ack") return handleAck({ ...packet, endpointId: event.endpointId });
    if (packet.kind === "message") return handleMessage(event.endpointId, packet);
  }

  let recovering = false;
  async function recoverTransport() {
    if (recovering || !uid) return;
    recovering = true;
    try {
      const api = activePlugin();
      if (!api) return;
      await api.start({ uid });
      const result = await api.getConnectedEndpoints();
      for (const id of (result?.endpointIds || [])) {
        endpoints.add(id);
        await identifyEndpoint(id);
      }
      await flushAll();
    } catch (error) { emit("klk:nearby-error", { message: String(error?.message || error) }); }
    finally { recovering = false; }
  }

  async function start(nextUid) {
    const api = activePlugin();
    if (!api || !global.Capacitor.isNativePlatform || !global.Capacitor.isNativePlatform()) return false;
    if (!nextUid) return false;
    if (uid && uid !== nextUid) {
      try { await api.stop(); } catch (_) { }
    }
    uid = nextUid;
    endpoints.clear();
    endpointOwners.clear();
    if (!listenersReady) {
      await api.addListener("connected", event => {
        if (event && event.endpointId) { endpoints.add(event.endpointId); return identifyEndpoint(event.endpointId); }
      });
      await api.addListener("disconnected", event => { if (event && event.endpointId) { endpoints.delete(event.endpointId); endpointOwners.delete(event.endpointId); } });
      await api.addListener("payload", event => handlePayload(event));
      await api.addListener("error", event => emit("klk:nearby-error", event));
      listenersReady = true;
    }
    if (!retryTimer) retryTimer = global.setInterval(() => { void recoverTransport(); }, 7000);
    try {
      await api.start({ uid });
      const result = await api.getConnectedEndpoints();
      (result && Array.isArray(result.endpointIds) ? result.endpointIds : []).forEach(endpointId => { endpoints.add(endpointId); void identifyEndpoint(endpointId); });
      return true;
    } catch (error) {
      emit("klk:nearby-error", { message: error && error.message || "No se pudo iniciar el puente cercano." });
      return false;
    }
  }

  async function stop() {
    const api = activePlugin();
    const oldUid = uid;
    uid = "";
    endpoints.clear();
    endpointOwners.clear();
    if (retryTimer) { global.clearInterval(retryTimer); retryTimer = null; }
    if (api && oldUid) { try { await api.stop(); } catch (_) { } }
  }

  global.klkNearbyStart = start;
  global.klkNearbyStop = stop;
  global.klkQueueNearbyMessage = queueMessage;
  global.klkNearbyMessageSynced = removeOutbox;
  global.klkNearbyGetInbox = getInbox;
  global.klkNearbyGetOutbox = getOutbox;
  global.klkNearbyForgetInboxMessage = removeInbox;

  if (global.document && global.document.addEventListener) {
    global.document.addEventListener("visibilitychange", () => {
      if (global.document.visibilityState === "visible" && uid) void start(uid);
    });
  }
})(window);
