import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../klk-nearby.js", import.meta.url), "utf8");

function createBridge({ conversationKnown = true, acceptedContacts = [] } = {}) {
  const store = new Map();
  const pluginListeners = new Map();
  const sent = [];
  const events = [];
  const api = {
    async addListener(name, callback) {
      pluginListeners.set(name, callback);
      return { remove() {} };
    },
    async start() {},
    async stop() {},
    async getConnectedEndpoints() { return { endpointIds: ["endpoint-1"] }; },
    async send(value) { sent.push(JSON.parse(value.data)); }
  };
  const window = {
    Capacitor: { isNativePlatform: () => true, registerPlugin: () => api },
    localStorage: {
      getItem(key) { return store.get(key) ?? null; },
      setItem(key, value) { store.set(key, String(value)); },
      removeItem(key) { store.delete(key); }
    },
    dispatchEvent(event) { events.push(event); },
    setInterval() { return 1; },
    clearInterval() {},
    auth: { currentUser: { uid: "uidReceiver" } },
    klkIsAcceptedContact: peerUid => acceptedContacts.includes(peerUid),
    db: {
      collection: () => ({ doc: () => ({ get: async () => ({ exists: conversationKnown, data: () => ({ members: ["uidReceiver", "uidSender"] }) }) }) })
    }
  };
  class CustomEvent { constructor(name, options) { this.type = name; this.detail = options.detail; } }
  vm.runInNewContext(source, { window, CustomEvent, console });
  return { window, api, pluginListeners, sent, store, events };
}

test("offline retries keep one ID and matching ACK clears the outbox", async () => {
  const bridge = createBridge();
  bridge.window.auth.currentUser.uid = "uidSender";
  await bridge.window.klkNearbyStart("uidSender");
  const message = {
    messageId: "message_12345678",
    conversationId: "uidReceiver__uidSender",
    fromUid: "uidSender",
    toUid: "uidReceiver",
    message: { type: "text", text: "prueba", uid: "uidSender", createdAtMs: 1234 }
  };
  assert.equal(bridge.window.klkQueueNearbyMessage(message), true);
  assert.equal(bridge.window.klkQueueNearbyMessage(message), true);
  await bridge.pluginListeners.get("connected")({ endpointId: "endpoint-1" });
  await bridge.pluginListeners.get("payload")({
    endpointId: "endpoint-1",
    data: JSON.stringify({ protocol: "klk-offline-v1", kind: "hello", fromUid: "uidReceiver" })
  });
  await new Promise(resolve => setImmediate(resolve));
  const sentMessages = bridge.sent.filter(packet => packet.kind === "message");
  assert.ok(sentMessages.length >= 1);
  assert.ok(sentMessages.every(packet => packet.messageId === message.messageId));
  await bridge.pluginListeners.get("payload")({
    endpointId: "endpoint-1",
    data: JSON.stringify({ protocol: "klk-offline-v1", kind: "ack", messageId: message.messageId, conversationId: message.conversationId, fromUid: "uidReceiver" })
  });
  const outbox = JSON.parse(bridge.store.get("klk-nearby-outbox-v1:uidSender"));
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].delivered, true);
  assert.equal(bridge.window.klkNearbyGetOutbox(message.conversationId).length, 1);
  bridge.window.klkNearbyMessageSynced(message.messageId, "uidSender");
  assert.equal(JSON.parse(bridge.store.get("klk-nearby-outbox-v1:uidSender")).length, 0);
});

test("incoming offline message is persisted once and ACKed on retries", async () => {
  const bridge = createBridge();
  await bridge.window.klkNearbyStart("uidReceiver");
  const packet = {
    protocol: "klk-offline-v1", kind: "message", messageId: "message_12345678",
    conversationId: "uidReceiver__uidSender", fromUid: "uidSender", toUid: "uidReceiver",
    message: { type: "text", text: "llegó sin internet", uid: "uidSender", displayName: "Contacto", createdAtMs: 4567 }
  };
  const receive = bridge.pluginListeners.get("payload");
  await receive({ endpointId: "endpoint-1", data: JSON.stringify({ protocol: "klk-offline-v1", kind: "hello", fromUid: "uidSender" }) });
  await receive({ endpointId: "endpoint-1", data: JSON.stringify(packet) });
  await receive({ endpointId: "endpoint-1", data: JSON.stringify(packet) });
  await new Promise(resolve => setImmediate(resolve));
  const inbox = JSON.parse(bridge.store.get("klk-nearby-inbox-v1:uidReceiver"));
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].text, "llegó sin internet");
  assert.equal(bridge.sent.filter(item => item.kind === "ack").length, 2);
  assert.equal(bridge.events.filter(event => event.type === "klk:nearby-message").length, 1);
});

test("accepted contact can receive while its conversation is missing from Firestore cache", async () => {
  const bridge = createBridge({ conversationKnown: false, acceptedContacts: ["uidSender"] });
  await bridge.window.klkNearbyStart("uidReceiver");
  const payload = bridge.pluginListeners.get("payload");
  await payload({
    endpointId: "endpoint-1",
    data: JSON.stringify({ protocol: "klk-offline-v1", kind: "hello", fromUid: "uidSender" })
  });
  await payload({
    endpointId: "endpoint-1",
    data: JSON.stringify({
      protocol: "klk-offline-v1", kind: "message", messageId: "message_offline_01",
      conversationId: "uidReceiver__uidSender", fromUid: "uidSender", toUid: "uidReceiver",
      message: { type: "text", text: "sin internet", uid: "uidSender", createdAtMs: 7890 }
    })
  });
  await new Promise(resolve => setImmediate(resolve));
  const inbox = JSON.parse(bridge.store.get("klk-nearby-inbox-v1:uidReceiver"));
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].text, "sin internet");
  assert.equal(bridge.sent.filter(item => item.kind === "ack").length, 1);
});
