/* KLK Puente: transporte nativo del chat y bandeja local por usuario.
 * Sin internet, el remitente conserva su escritura en Firestore local y en esta
 * bandeja; Nearby entrega el mismo ID, que evita duplicados al sincronizar.
 * No funciona como transporte web: requiere APK Android y Google Play services.
 */
(function (root, factory) {
  const api = factory(root);
  root.KLKOfflineChat = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window === "undefined" ? globalThis : window, function (root) {
  "use strict";
  const LIMIT = 400, MAX_AGE = 90 * 86400000;
  const UID = /^[A-Za-z0-9_-]{6,128}$/;
  const MSG_ID = /^[A-Za-z0-9_-]{6,128}$/;
  const clean = value => String(value || "").trim();

  function create(options = {}) {
    const storage = options.storage || root.localStorage;
    const now = options.now || (() => Date.now());
    const onChange = options.onChange || (() => {});
    const onError = options.onError || (() => {});
    let selfUid = null, native = options.plugin || null, started = false;
    let listeners = [], timer = null, starting = null, retry = null;
    const connected = new Set(), inflight = new Set(), ackPending = new Map();

    const storeKey = () => "klk-nearby-mail-v1-" + selfUid;
    function read() {
      if (!selfUid) return { inbox: [], outbox: [] };
      try {
        const data = JSON.parse(storage.getItem(storeKey()) || "{}");
        return {
          inbox: Array.isArray(data.inbox) ? data.inbox : [],
          outbox: Array.isArray(data.outbox) ? data.outbox : []
        };
      } catch (_) { return { inbox: [], outbox: [] }; }
    }
    function write(data) {
      if (!selfUid) return;
      const valid = item => item && Number.isFinite(item.at) && item.at > now() - MAX_AGE
        && (!item.expiresAt || item.expiresAt > now());
      data.inbox = data.inbox.filter(valid).slice(-LIMIT);
      data.outbox = data.outbox.filter(valid).slice(-LIMIT);
      try { storage.setItem(storeKey(), JSON.stringify(data)); }
      catch (error) { onError("No se pudo guardar el mensaje sin internet: " + error.message); return false; }
      onChange();
      return true;
    }
    function getNative() {
      if (native) return native;
      const cap = root.Capacitor;
      if (!cap || (cap.isNativePlatform && !cap.isNativePlatform())) return null;
      native = cap.Plugins && cap.Plugins.KLKNearby;
      if (!native && typeof cap.registerPlugin === "function") native = cap.registerPlugin("KLKNearby");
      return native;
    }
    function validMessage(p, source) {
      if (!p || p.v !== 1 || p.kind !== "text" || p.to !== selfUid || p.uid !== source
        || !UID.test(source) || !MSG_ID.test(p.id) || typeof p.text !== "string"
        || !p.text.trim() || p.text.length > 4000 || !Number.isFinite(p.at)) return false;
      if (p.cid !== [selfUid, source].sort().join("__")) return false;
      if (p.expiresAt && (!Number.isFinite(p.expiresAt) || p.expiresAt <= now())) return false;
      return true;
    }
    async function transmit(peer, packet) {
      if (!started || !connected.has(peer) || !getNative()) return false;
      try {
        await native.send({ uid: peer, packet: JSON.stringify(packet) });
        return true;
      } catch (error) { onError("KLK Puente envío: " + (error.message || error)); return false; }
    }
    async function flush(peer) {
      if (!selfUid || !started) return;
      const items = read().outbox.filter(p => !p.delivered && (!peer || p.to === peer));
      for (const item of items) {
        const key = item.id + "|" + item.to;
        if (inflight.has(key) || !connected.has(item.to)) continue;
        inflight.add(key);
        try {
          await transmit(item.to, { v: 1, kind: "text", id: item.id,
            cid: item.cid, uid: item.uid, to: item.to, text: item.text,
            at: item.at, ...(item.expiresAt ? { expiresAt: item.expiresAt } : {}) });
        } finally { inflight.delete(key); }
      }
    }
    async function sendAck(peer, id) {
      if (!connected.has(peer) || !(await transmit(peer, { v: 1, kind: "ack", from: selfUid, to: peer, id }))) {
        if (!ackPending.has(peer)) ackPending.set(peer, new Set());
        ackPending.get(peer).add(id);
      }
    }
    async function flushAcks(peer) {
      const ids = ackPending.get(peer);
      if (!ids) return;
      ackPending.delete(peer);
      for (const id of ids) await sendAck(peer, id);
    }
    async function receive(event) {
      // La recepción puede adelantarse al evento de conexión en el otro Android.
      // El plugin nativo sólo emite paquetes de un enlace Nearby aceptado.
      if (!event || !selfUid || !UID.test(event.uid)) return;
      let packet;
      try { packet = JSON.parse(event.packet); } catch (_) { return; }
      if (packet && packet.v === 1 && packet.kind === "ack"
        && packet.from === event.uid && packet.to === selfUid && MSG_ID.test(packet.id)) {
        const data = read();
        let touched = false;
        data.outbox.forEach(item => {
          if (item.id === packet.id && item.to === packet.from && !item.delivered) {
            item.delivered = true;
            touched = true;
          }
        });
        if (touched) write(data);
        return;
      }
      if (!validMessage(packet, event.uid)) return;
      const data = read();
      if (!data.inbox.some(p => p.id === packet.id && p.uid === packet.uid)) {
        data.inbox.push(packet);
        if (!write(data)) return; // No confirmar una entrega que no quedó guardada.
      }
      await sendAck(event.uid, packet.id);
    }
    function start(uid) {
      if (starting) return starting;
      starting = startInternal(uid).finally(() => { starting = null; });
      return starting;
    }
    async function startInternal(uid) {
      if (!UID.test(uid)) return false;
      if (started && selfUid === uid) return true;
      if (selfUid && selfUid !== uid) await stop();
      selfUid = uid;
      const plug = getNative();
      if (!plug || typeof plug.start !== "function") { onError("KLK Puente: plugin Android no disponible"); return false; }
      try {
        listeners = [
          await plug.addListener("connection", event => {
            if (!selfUid || !UID.test(event.uid)) return;
            if (event.connected) { connected.add(event.uid); void flushAcks(event.uid); void flush(event.uid); }
            else connected.delete(event.uid);
            onChange();
          }),
          await plug.addListener("packet", event => { void receive(event); }),
          await plug.addListener("bridgeError", event => onError("KLK Puente: " + (event.message || "Error nativo")))
        ];
        await plug.start({ uid });
        started = true;
        timer = setInterval(() => { for (const peer of connected) void flushAcks(peer); void flush(); }, 5000);
        for (const peer of connected) void flushAcks(peer);
        await flush();
        return true;
      } catch (error) {
        onError("KLK Puente no disponible: " + (error.message || error));
        for (const handle of listeners) await handle.remove().catch(() => {});
        listeners = [];
        connected.clear();
        if (retry) clearTimeout(retry);
        retry = setTimeout(() => { retry = null; if (selfUid === uid && !started) void start(uid); }, 15000);
        return false;
      }
    }
    async function reconnect(peer) {
      if (starting) await starting;
      const uid = selfUid;
      if (!uid) return false;
      if (!started && !(await start(uid))) return false;
      if (peer && connected.has(peer)) {
        await flush(peer);
        return true;
      }
      const plug = getNative();
      if (!peer || !plug || typeof plug.connectPeer !== "function") return started;
      try {
        await plug.connectPeer({ uid: peer });
        return true;
      } catch (error) {
        onError("No se pudo solicitar conexión con el contacto: " + (error.message || error));
        return false;
      }
    }
    async function stop() {
      if (retry) { clearTimeout(retry); retry = null; }
      if (timer) { clearInterval(timer); timer = null; }
      started = false;
      connected.clear();
      inflight.clear();
      ackPending.clear();
      for (const handle of listeners) await handle.remove().catch(() => {});
      listeners = [];
      if (native && typeof native.stop === "function") await native.stop().catch(() => {});
      selfUid = null;
      onChange();
    }
    function queue(message) {
      // La bandeja local es la fuente duradera del mensaje pendiente. Nearby es
      // un transporte opcional: la falta del plugin nunca debe descartar el texto.
      if (!message || !UID.test(message.uid || "")) return false;
      if (!selfUid) selfUid = message.uid;
      if (message.uid !== selfUid || !UID.test(message.to || "")
        || !MSG_ID.test(message.id || "") || message.cid !== [selfUid, message.to].sort().join("__")
        || typeof message.text !== "string" || !message.text.trim()) return false;
      const data = read();
      if (data.outbox.some(item => item.id === message.id)) return true;
      data.outbox.push({ v: 1, kind: "text", id: message.id, cid: message.cid,
        uid: selfUid, to: message.to, text: message.text, at: Number(message.at) || now(),
        ...(message.expiresAt ? { expiresAt: message.expiresAt } : {}), delivered: false });
      if (!write(data)) return false;
      // Si Nearby no está disponible, el outbox permanece hasta que Firebase
      // confirme la escritura o el transporte local pueda iniciarse.
      if (getNative()) void flush(message.to);
      return true;
    }
    function list(conversationId) {
      if (!selfUid) return [];
      const data = read();
      return data.inbox.concat(data.outbox).filter(item =>
        item.cid === conversationId && (!item.expiresAt || item.expiresAt > now())
      ).sort((a,b) => a.at - b.at);
    }
    function prune(conversationId, ids) {
      if (!selfUid || !Array.isArray(ids) || !ids.length) return;
      const set = new Set(ids);
      const data = read();
      const inbox = data.inbox.length, outbox = data.outbox.length;
      data.inbox = data.inbox.filter(item => item.cid !== conversationId || !set.has(item.id));
      data.outbox = data.outbox.filter(item => item.cid !== conversationId || !set.has(item.id));
      if (data.inbox.length !== inbox || data.outbox.length !== outbox) write(data);
    }
    return {
      start, stop, reconnect, queue, list, prune, flush,
      connectedUsers: () => Array.from(connected),
      isAvailable: () => Boolean(getNative())
    };
  }
  return { create };
});
