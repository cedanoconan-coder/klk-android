const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../klk-puente-core.js");

test("construye mensajes estables para el ID determinista del chat", () => {
  const envelope = Core.createEnvelope({ id: "msg-1", conversationId: "a__b", uid: "a", toUid: "b", data: { type: "text", text: "hola" }, createdAt: 123 });
  assert.equal(envelope.id, "msg-1");
  assert.equal(envelope.data.createdAt, 123);
  assert.equal(Core.validateEnvelope(envelope, "b", "a"), true);
});

test("rechaza conversación, destinatario, par o tipo manipulado", () => {
  const valid = Core.createEnvelope({ id: "msg-1", conversationId: "a__b", uid: "a", toUid: "b", data: { type: "text", text: "hola" }, createdAt: 123 });
  assert.throws(() => Core.createEnvelope({ ...valid, conversationId: "a__c" }));
  assert.equal(Core.validateEnvelope(valid, "c", "a"), false);
  assert.equal(Core.validateEnvelope({ ...valid, conversationId: "a__c" }, "b", "a"), false);
  assert.equal(Core.validateEnvelope({ ...valid, data: { type: "admin" } }, "b", "a"), false);
});

test("mezcla cola local y Firestore sin duplicar ID y conserva orden cronológico", () => {
  const merged = Core.mergeMessages([{ id: "same", createdAt: 2 }, { id: "later", createdAt: 3 }], [{ id: "same", createdAt: 1 }, { id: "first", createdAt: 0 }]);
  assert.deepEqual(merged.map(item => item.id), ["first", "same", "later"]);
});

test("rechaza paquetes Nearby demasiado grandes", () => {
  const envelope = Core.createEnvelope({ id: "msg-1", conversationId: "a__b", uid: "a", toUid: "b", data: { type: "text", text: "x".repeat(25000) }, createdAt: 123 });
  assert.equal(Core.validateEnvelope(envelope, "b", "a"), false);
  const emoji = Core.createEnvelope({ id: "msg-2", conversationId: "a__b", uid: "a", toUid: "b", data: { type: "text", text: "😀".repeat(7000) }, createdAt: 123 });
  assert.equal(Core.validateEnvelope(emoji, "b", "a"), false);
});
