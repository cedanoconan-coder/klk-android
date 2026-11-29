(function () {
  "use strict";
  const Core = window.KlkPuenteCore;
  const KEY_PREFIX = "klk-puente-v1:";
  const OUTBOX_LIMIT = 300;
  const INBOX_LIMIT = 300;
  let auth = null, db = null, uid = null, plugin = null, started = false;
  const listeners = [];
  const peers = new Map();

  function storageKey(kind) { return KEY_PREFIX + kind + ":" + uid; }
  function read(kind) { try { const value = JSON.parse(localStorage.getItem(storageKey(kind)) || "[]"); return Array.isArray(value) ? value : []; } catch (_) { return []; } }
  function write(kind, items, limit) { try { localStorage.setItem(storageKey(kind), JSON.stringify(items.slice(-limit))); return true; } catch (error) { console.warn("KLK Puente: no se pudo guardar la cola local", error); return false; } }
  function status(text) { const el = document.getElementById("chatStatus"); if (el) el.textContent = text; }
  function isNative() { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }
  function knownPeer(conversationId) {
    const members = String(conversationId || "").split("__");
    return members.length === 2 && members.includes(uid) ? members.find(value => value !== uid) : null;
  }
  function sendToPeer(envelope, targetUid) {
    if (!plugin) return;
    for (const [endpointId, peerUid] of peers) {
      if (!targetUid || peerUid === targetUid) plugin.send({ endpointId, text: JSON.stringify(envelope) }).catch(() => {});
    }
  }
  function flushToPeer(peerUid) { read("outbox").filter(item => item.toUid === peerUid).forEach(item => sendToPeer(item, peerUid)); }
  function remove(kind, id) { write(kind, read(kind).filter(item => item.id !== id), kind === "outbox" ? OUTBOX_LIMIT : INBOX_LIMIT); }
  function pushOnce(envelope) {
    const sent=read("pushes");
    if(sent.includes(envelope.id))return;
    sent.push(envelope.id);write("pushes",sent,OUTBOX_LIMIT);
    if(typeof window.sendKlkPushForMessage==="function")void window.sendKlkPushForMessage(envelope.conversationId,envelope.id);
  }

  async function persistOwn(envelope) {
    if (!db || !uid || envelope.uid !== uid) return;
    const ref = db.collection("conversations").doc(envelope.conversationId).collection("messages").doc(envelope.id);
    const payload = { ...envelope.data, uid, createdAt: firebase.firestore.Timestamp.fromMillis(envelope.createdAt) };
    if (Number.isFinite(payload.expiresAt)) payload.expiresAt = firebase.firestore.Timestamp.fromMillis(Date.now() + Math.max(0, payload.expiresAt - envelope.createdAt));
    // Firestore queues this locally while offline. Keep a separate durable Firestore
    // queue until the server confirms; the radio outbox stays until the peer acks it.
    ref.set(payload).then(() => { remove("cloud", envelope.id); pushOnce(envelope); }).catch(async error => {
      if (navigator.onLine) {
        try {
          const existing = await ref.get({ source: "server" });
          if (existing.exists && existing.data().uid === uid) { remove("cloud", envelope.id); pushOnce(envelope); return; }
        } catch (_) {}
      }
      console.warn("KLK Puente: mensaje pendiente de sincronización", error);
    });
  }

  async function receiveMessage(envelope, peerUid) {
    if (!Core.validateEnvelope(envelope, uid, peerUid)) return;
    const conversationRef = db.collection("conversations").doc(envelope.conversationId);
    // Accept only an already-known two-member conversation. The deterministic ID,
    // recipient, and the connected peer must all agree before showing the payload.
    let conversation = null;
    try { conversation = await conversationRef.get({ source: "cache" }); } catch (_) {}
    if (!conversation || !conversation.exists) {
      if (navigator.onLine) { try { conversation = await conversationRef.get({ source: "server" }); } catch (_) {} }
    }
    const members = conversation && conversation.exists && conversation.data().members;
    if (!Array.isArray(members) || members.length !== 2 || !members.includes(uid) || !members.includes(peerUid)) return;
    const messageRef = conversationRef.collection("messages").doc(envelope.id);
    try {
      const existing = await messageRef.get({ source: "cache" });
      if (existing.exists) {
        remove("inbox", envelope.id);
        const endpointId = [...peers].find(([, id]) => id === peerUid)?.[0];
        if (endpointId) plugin.send({ endpointId, text: JSON.stringify({ kind: "ack", id: envelope.id }) }).catch(() => {});
        return;
      }
    } catch (_) {}
    const inbox = read("inbox");
    if (!inbox.some(item => item.id === envelope.id)) inbox.push({ id: envelope.id, conversationId: envelope.conversationId, uid: envelope.uid, createdAt: envelope.createdAt, data: envelope.data, nearbyPending: true });
    if(!write("inbox", inbox, INBOX_LIMIT))return;
    const endpointId = [...peers].find(([, id]) => id === peerUid)?.[0];
    if (endpointId) plugin.send({ endpointId, text: JSON.stringify({ kind: "ack", id: envelope.id }) }).catch(() => {});
    window.dispatchEvent(new CustomEvent("klk-puente-message", { detail: { conversationId: envelope.conversationId, id: envelope.id } }));
  }

  function onPayload(event) {
    let parsed;
    try { parsed = JSON.parse(event.text); } catch (_) { return; }
    if (parsed && parsed.kind === "hello" && typeof parsed.uid === "string" && parsed.uid.length > 0 && parsed.uid.length <= 128) {
      const previousPeer = peers.get(event.endpointId);
      peers.set(event.endpointId, parsed.uid);
      if (!previousPeer) plugin.send({ endpointId: event.endpointId, text: JSON.stringify({ kind: "hello", uid }) }).catch(() => {});
      flushToPeer(parsed.uid);
      return;
    }
    const peerUid = peers.get(event.endpointId);
    if (peerUid && parsed && parsed.kind === "ack" && typeof parsed.id === "string") { remove("outbox", parsed.id); return; }
    if (peerUid && parsed && parsed.kind === "message") receiveMessage(parsed, peerUid).catch(error => console.warn("KLK Puente: no se pudo procesar mensaje cercano", error));
  }

  async function start(nextAuth, nextDb) {
    auth = nextAuth; db = nextDb;
    const current = auth && auth.currentUser;
    if (!current) return;
    uid = current.uid;
    if (!isNative() || started) return;
    plugin = window.Capacitor.Plugins && window.Capacitor.Plugins.KlkNearby;
    if (!plugin && typeof window.Capacitor.registerPlugin === "function") plugin = window.Capacitor.registerPlugin("KlkNearby");
    if (!plugin) { console.warn("KLK Puente: el plugin nativo no está en esta compilación."); return; }
    started = true;
    listeners.push(await plugin.addListener("connection", event => {
      if (event.connected) plugin.send({ endpointId: event.endpointId, text: JSON.stringify({ kind: "hello", uid }) }).catch(() => {});
      else peers.delete(event.endpointId);
    }));
    listeners.push(await plugin.addListener("payload", onPayload));
    listeners.push(await plugin.addListener("error", event => {
      started = false;
      plugin.stop().catch(() => {});
      status("KLK Puente: revisa Bluetooth y los permisos de dispositivos cercanos.");
      console.warn("KLK Puente Nearby", event);
    }));
    try {
      await plugin.start();
      for (const item of read("cloud")) persistOwn(item);
    } catch (error) {
      started = false;
      status("KLK Puente no pudo iniciar. Revisa permisos de dispositivos cercanos y Bluetooth.");
      console.warn("KLK Puente: no se pudo activar Nearby Connections", error);
    }
  }

  function stop() {
    started = false; peers.clear();
    listeners.splice(0).forEach(handle => { try { handle.remove(); } catch (_) {} });
    if (plugin) plugin.stop().catch(() => {});
    plugin = null; auth = null; db = null; uid = null;
  }

  function sendMessage(conversationId, payload) {
    const current = auth && auth.currentUser;
    if (!current) throw new Error("Inicia sesión antes de enviar mensajes.");
    uid = current.uid;
    const toUid = knownPeer(conversationId);
    if (!toUid) throw new Error("No se pudo identificar a la otra persona de esta conversación.");
    const id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "klk-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    const data = { ...payload };
    delete data.createdAt;
    if (data.expiresAt && typeof data.expiresAt.toMillis === "function") data.expiresAt = data.expiresAt.toMillis();
    const envelope = Core.createEnvelope({ id, conversationId, uid, toUid, data, createdAt: Date.now() });
    if (isNative()) { const outbox = read("outbox"); outbox.push(envelope); write("outbox", outbox, OUTBOX_LIMIT); }
    const cloud = read("cloud"); cloud.push(envelope); write("cloud", cloud, OUTBOX_LIMIT);
    sendToPeer(envelope, toUid);
    persistOwn(envelope);
    return { id };
  }

  function getPending(conversationId, serverIds) {
    const seen = new Set(serverIds || []);
    const cached=read("inbox");
    const inbox = cached.filter(item => {
      if(Number.isFinite(item.data&&item.data.expiresAt)&&item.data.expiresAt<=Date.now())return false;
      if (seen.has(item.id)) return false;
      return item.conversationId === conversationId;
    });
    const allIds = new Set((serverIds || []));
    write("inbox",cached.filter(item=>Number.isFinite(item.data&&item.data.expiresAt)?item.data.expiresAt>Date.now():true),INBOX_LIMIT);
    for (const item of cached) if (allIds.has(item.id)) remove("inbox", item.id);
    return Core.mergeMessages([], inbox).map(item => ({ id: item.id, data: item.data, createdAt: item.createdAt, nearbyPending: true }));
  }

  window.addEventListener("online", () => {
    if (!auth || !auth.currentUser || !db) return;
    read("cloud").forEach(persistOwn);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && auth && auth.currentUser && db && !started) void start(auth, db);
  });
  window.addEventListener("klk-puente-message", event => {
    if (typeof window.klkReloadCurrentMessages === "function") window.klkReloadCurrentMessages();
  });
  window.KlkPuente = { start, stop, sendMessage, getPending, isNative };
})();
