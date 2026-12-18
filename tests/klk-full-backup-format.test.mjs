import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { openFullBackup, sealFullBackup } from "../klk-full-backup-format.mjs";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const password = "KLK Familia recovery phrase 2026";
const uid = "test-account-001";

test("round-trip cifra, autentica y recupera todos los registros", async () => {
  const items = [
    { id: "chat:1", kind: "conversation", data: { title: "Familia", messages: 3 } },
    { id: "media:1", kind: "attachment", data: { name: "foto.jpg", bytes: "AQID" } },
    { id: "key:1", kind: "e2ee-key-reference", data: { room: "room-1", wrapped: true } }
  ];
  const envelope = await sealFullBackup({ uid, password, items, blockBytes: 1024 });
  assert.equal(envelope.format, "klk-full-backup-v1");
  assert.equal(JSON.stringify(envelope).includes("Familia"), false);
  const restored = await openFullBackup({ envelope, uid, password });
  assert.equal(restored.itemCount, items.length);
  assert.deepEqual(restored.items, items);
});

test("rechaza frase incorrecta, cuenta incorrecta y bloque alterado", async () => {
  const envelope = await sealFullBackup({ uid, password, items: [{ id: "m1", kind: "message", data: "hola" }] });
  await assert.rejects(openFullBackup({ envelope, uid, password: "otra frase incorrecta" }));
  await assert.rejects(openFullBackup({ envelope, uid: "other-account", password }));
  const tampered = structuredClone(envelope);
  tampered.blocks[0].ciphertext = tampered.blocks[0].ciphertext.slice(0, -4) + "AAAA";
  await assert.rejects(openFullBackup({ envelope: tampered, uid, password }));
});

test("rechaza IDs duplicados y elementos excesivos", async () => {
  await assert.rejects(sealFullBackup({ uid, password, items: [
    { id: "same", kind: "message", data: 1 }, { id: "same", kind: "message", data: 2 }
  ] }), /duplicado/);
  await assert.rejects(sealFullBackup({ uid, password, items: [
    { id: "large", kind: "attachment", data: "x".repeat(2 * 1024 * 1024) }
  ] }), /2 MiB/);
});

test("respaldo vacío produce manifiesto válido", async () => {
  const envelope = await sealFullBackup({ uid, password, items: [] });
  const restored = await openFullBackup({ envelope, uid, password });
  assert.equal(restored.itemCount, 0);
  assert.deepEqual(restored.items, []);
});

test("el almacenamiento Android acepta el sobre integral cifrado por bloques", () => {
  const source = readFileSync(new URL("../android-plugin/com/klk/familia/ScreenProtectionPlugin.java", import.meta.url), "utf8");
  assert.match(source, /"klk-full-backup-v1"/);
  assert.match(source, /blocks\.optJSONObject\(i\)/);
  assert.equal((source.match(/isEncryptedBackupEnvelope\(/g) || []).length, 3);
});
