import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { openFullBackup, sealFullBackup } from "../klk-full-backup-format.mjs";
import { inventoryDirectConversations } from "../klk-full-backup-inventory.mjs";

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
  assert.match(source,/isEncryptedBackupEnvelope\(keyEnvelope\) && isEncryptedBackupEnvelope\(historyEnvelope\)/);
  assert.match(source,/!isEncryptedBackupEnvelope\(e\) \|\| !isScheduledBackupFilename/);
});

test("inventario paginado solo incluye chats directos con membresía exacta", async () => {
  const pages = [
    { docs: [
      { id: "a", data: { members: [uid, "peer-a"] } },
      { id: "b", data: { members: [uid, "peer-b", "peer-c"] } }
    ], nextCursor: "b", hasMore: true },
    { docs: [
      { id: "c", data: { members: [uid, "peer-c"] } }
    ], nextCursor: "c", hasMore: false }
  ];
  const calls = [];
  const result = await inventoryDirectConversations({
    uid,
    pageSize: 2,
    fetchPage: async args => { calls.push(args); return pages.shift(); }
  });
  assert.deepEqual(result.conversations, [
    { id: "a", peerUid: "peer-a" },
    { id: "c", peerUid: "peer-c" }
  ]);
  assert.equal(result.skippedNonDirect, 1);
  assert.equal(result.truncated, false);
  assert.deepEqual(calls.map(x => x.afterId), [null, "b"]);
});

test("inventario declara cobertura parcial al alcanzar el límite", async () => {
  const result = await inventoryDirectConversations({
    uid,
    pageSize: 2,
    maxConversations: 1,
    fetchPage: async () => ({
      docs: [
        { id: "a", data: { members: [uid, "peer-a"] } },
        { id: "b", data: { members: [uid, "peer-b"] } }
      ],
      nextCursor: "b",
      hasMore: true
    })
  });
  assert.equal(result.conversations.length, 1);
  assert.equal(result.truncated, true);
  assert.equal(result.coverage, "partial");
});

test("inventario rechaza cursores estancados e IDs repetidos", async () => {
  await assert.rejects(inventoryDirectConversations({
    uid,
    fetchPage: async () => ({ docs: [{ id: "a", data: { members: [uid, "p"] } }], nextCursor: "wrong", hasMore: true })
  }), /Cursor/);
  await assert.rejects(inventoryDirectConversations({
    uid,
    fetchPage: async ({ afterId }) => afterId
      ? ({ docs: [{ id: "a", data: { members: [uid, "p"] } }], hasMore: false })
      : ({ docs: [{ id: "a", data: { members: [uid, "p"] } }], nextCursor: "a", hasMore: true })
  }), /duplicados/);
});

test("el inventario Firestore usa membresía del servidor y cursor estable", () => {
  const source = readFileSync(new URL("../klk-chat-archive.js", import.meta.url), "utf8");
  assert.match(source, /where\("members","array-contains",uid\)/);
  assert.match(source, /FieldPath\.documentId\(\)/);
  assert.match(source, /get\(\{source:"server"\}\)/);
  assert.match(source, /inventoryDirectConversations/);
});


import { inventoryConversationMessages } from "../klk-full-backup-message-inventory.mjs";

function encryptedMessage(id, sender = uid) {
  return {
    id,
    data: {
      type: "encrypted",
      encryptionVersion: 1,
      encryptedContent: { content: "ciphertext" },
      uid: sender,
      deviceId: "device-1",
      createdAt: { toMillis: () => 1700000000000 }
    }
  };
}

test("inventario de mensajes pagina y solo enumera mensajes E2EE permanentes", async () => {
  const pages = [
    {
      docs: [
        encryptedMessage("m1"),
        { id: "expired", data: { ...encryptedMessage("expired").data, expiresAt: 123 } }
      ],
      nextCursor: "expired",
      hasMore: true
    },
    {
      docs: [encryptedMessage("m2", "peer-a")],
      nextCursor: "m2",
      hasMore: false
    }
  ];
  const calls = [];
  const result = await inventoryConversationMessages({
    uid,
    conversationId: "dm-1",
    pageSize: 2,
    fetchPage: async args => { calls.push(args); return pages.shift(); }
  });
  assert.deepEqual(result.messageIds, ["m1", "m2"]);
  assert.equal(result.skipped, 1);
  assert.equal(result.coverage, "enumerated");
  assert.deepEqual(calls.map(call => call.afterId), [null, "expired"]);
  assert.equal(JSON.stringify(result).includes("ciphertext"), false);
});

test("inventario de mensajes informa cobertura parcial al alcanzar el límite", async () => {
  const result = await inventoryConversationMessages({
    uid,
    conversationId: "dm-1",
    pageSize: 2,
    maxMessages: 1,
    fetchPage: async () => ({
      docs: [encryptedMessage("m1"), encryptedMessage("m2")],
      nextCursor: "m2",
      hasMore: true
    })
  });
  assert.deepEqual(result.messageIds, ["m1"]);
  assert.equal(result.truncated, true);
  assert.equal(result.coverage, "partial");
});

test("inventario de mensajes rechaza cursores inválidos y documentos repetidos", async () => {
  await assert.rejects(inventoryConversationMessages({
    uid,
    conversationId: "dm-1",
    fetchPage: async () => ({
      docs: [encryptedMessage("m1")],
      nextCursor: "not-m1",
      hasMore: true
    })
  }), /Cursor/);
  await assert.rejects(inventoryConversationMessages({
    uid,
    conversationId: "dm-1",
    fetchPage: async ({ afterId }) => afterId
      ? ({ docs: [encryptedMessage("m1")], hasMore: false })
      : ({ docs: [encryptedMessage("m1")], nextCursor: "m1", hasMore: true })
  }), /duplicados/);
});


test("el inventario de mensajes consulta Firestore autenticado y verifica membresía DM", () => {
  const source = readFileSync(new URL("../klk-chat-archive.js", import.meta.url), "utf8");
  assert.match(source, /inventoryMessages:async\(uid,conversationId\)/);
  assert.match(source, /doc\(conversationId\)\.get\(\{source:"server"\}\)/);
  assert.match(source, /members\.length!==2\|\|!members\.includes\(uid\)/);
  assert.match(source, /collection\("messages"\)[\s\S]{0,180}orderBy\(firebase\.firestore\.FieldPath\.documentId\(\)\)/);
  assert.match(source, /inventoryConversationMessages/);
  assert.match(source, /Cobertura parcial: límite de 500 mensajes/);
});

import { chatArchiveToFullBackupItems, fullBackupItemsToChatArchive, chatsToFullBackupItems, fullBackupItemsToChatArchives } from "../klk-full-backup-chat-items.mjs";

test("un chat descifrado se empaqueta y reconstruye sin perder IDs de origen", () => {
  const chat = {
    chatName: "Familia",
    messages: [
      { sourceId: "m1", mine: true, at: 1700000000000, type: "text", text: "Hola" },
      { sourceId: "m2", mine: false, at: 1700000001000, type: "location", latitude: 18.5, longitude: -68.4 }
    ]
  };
  const items = chatArchiveToFullBackupItems({ conversationId: "dm-1", chat, omitted: 2, failed: 0 });
  const restored = fullBackupItemsToChatArchive(items, uid);
  assert.equal(restored.chatName, "Familia");
  assert.deepEqual(restored.messages, chat.messages);
  const report = items.find(item => item.kind === "backup-report");
  assert.equal(report.data.omittedCount, 2);
  assert.equal(report.data.failedCount, 0);
  assert.equal(report.data.coverage, "selected-conversation-only");
});

test("adjuntos grandes se dividen en elementos menores y se reconstruyen", () => {
  const bytes = new Uint8Array(1_000_000);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
  const base64 = Buffer.from(bytes).toString("base64");
  const chat = {
    chatName: "Archivos",
    messages: [
      { sourceId: "photo-1", mine: false, at: 1700000000000, type: "attachment", name: "foto.jpg", data: base64 }
    ]
  };
  const items = chatArchiveToFullBackupItems({ conversationId: "dm-files", chat });
  assert.ok(items.filter(item => item.kind === "attachment-chunk").length > 1);
  for (const item of items) assert.ok(Buffer.byteLength(JSON.stringify(item)) < 2 * 1024 * 1024);
  const restored = fullBackupItemsToChatArchive(items, uid);
  assert.equal(restored.messages[0].data, base64);
});

test("el scheduler genera el sobre por bloques y el visor lo abre", () => {
  const scheduler = readFileSync(new URL("../klk-backup-schedule.js", import.meta.url), "utf8");
  const archive = readFileSync(new URL("../klk-chat-archive.js", import.meta.url), "utf8");
  assert.match(scheduler, /sealFullBackup/);
  assert.match(scheduler, /klk-respaldo-/);
  assert.match(scheduler, /sealRecoveryBundle/);
  assert.match(archive, /openFullBackup/);
  assert.match(archive, /fullBackupItemsToChatArchive/);
  assert.match(archive, /sourceId:doc\.id/);
});

test("el respaldo de chat se cifra por bloques y se reconstruye desde el sobre", async () => {
  const chat = {
    chatName: "Prueba",
    messages: [{ sourceId: "msg-42", mine: true, at: 1700000000000, type: "text", text: "Mensaje protegido" }]
  };
  const items = chatArchiveToFullBackupItems({ conversationId: "dm-roundtrip", chat });
  const envelope = await sealFullBackup({ uid, password, items, blockBytes: 1024 });
  const opened = await openFullBackup({ envelope, uid, password });
  const restored = fullBackupItemsToChatArchive(opened.items, uid);
  assert.deepEqual(restored.messages, chat.messages);
  assert.equal(opened.itemCount, items.length);
});

test("el lector rechaza adjuntos con fragmentos faltantes", () => {
  const bytes = new Uint8Array(1_000_000);
  const chat = {
    chatName: "Adjunto",
    messages: [{ sourceId: "file-1", mine: true, at: 1700000000000, type: "attachment",
      name: "documento.pdf", data: Buffer.from(bytes).toString("base64") }]
  };
  const items = chatArchiveToFullBackupItems({ conversationId: "dm-missing", chat });
  const broken = items.filter(item => item.kind !== "attachment-chunk" || item.data.partIndex !== 0);
  assert.throws(() => fullBackupItemsToChatArchive(broken, uid), /Faltan fragmentos/);
});


test("inventario limita los documentos explorados y declara cobertura parcial", async () => {
  const pages = [
    {
      docs: [
        { id: "group-a", data: { members: [uid, "peer-a", "peer-b"] } },
        { id: "group-b", data: { members: [uid, "peer-c", "peer-d"] } }
      ],
      nextCursor: "group-b",
      hasMore: true
    },
    {
      docs: [
        { id: "group-c", data: { members: [uid, "peer-e", "peer-f"] } }
      ],
      nextCursor: "group-c",
      hasMore: true
    }
  ];
  const result = await inventoryDirectConversations({
    uid,
    pageSize: 2,
    maxScannedDocuments: 3,
    fetchPage: async () => pages.shift()
  });
  assert.equal(result.scannedDocuments, 3);
  assert.equal(result.conversations.length, 0);
  assert.equal(result.truncated, true);
  assert.equal(result.coverage, "partial");
});

test("inventario rechaza un límite de exploración inválido", async () => {
  await assert.rejects(inventoryDirectConversations({
    uid,
    maxScannedDocuments: 0,
    fetchPage: async () => ({ docs: [], hasMore: false })
  }), /Límite de documentos explorados/);
});


test("el formato limita cantidad total de elementos y bytes antes de cifrar", async () => {
  const tooMany = Array.from({ length: 10001 }, (_, index) => ({
    id: "item-" + index, kind: "message", data: "x"
  }));
  await assert.rejects(
    sealFullBackup({ uid, password, items: tooMany }),
    /10.000 elementos/
  );

  const tooLarge = Array.from({ length: 9 }, (_, index) => ({
    id: "large-" + index, kind: "attachment", data: "x".repeat(1_900_000)
  }));
  await assert.rejects(
    sealFullBackup({ uid, password, items: tooLarge }),
    /16 MiB/
  );
});


test("el lector rechaza sobres cifrados sobredimensionados antes de descifrarlos", async () => {
  const envelope = await sealFullBackup({
    uid, password, items: [{ id: "bounded", kind: "message", data: "ok" }]
  });
  const oversized = structuredClone(envelope);
  oversized.blocks[0].ciphertext = "A".repeat(2_800_000);
  await assert.rejects(
    openFullBackup({ envelope: oversized, uid, password }),
    /fuera de límites/
  );
});


test("un solo paquete agrupa y reconstruye varias conversaciones directas", () => {
  const chats = [
    {
      conversationId: "dm-family",
      chat: { chatName: "Familia", messages: [
        { sourceId: "f1", mine: true, at: 1700000000000, type: "text", text: "Hola familia" }
      ] }
    },
    {
      conversationId: "dm-friends",
      chat: { chatName: "Amigos", messages: [
        { sourceId: "a1", mine: false, at: 1700000001000, type: "text", text: "¿Todo bien?" },
        { sourceId: "a2", mine: true, at: 1700000002000, type: "location", latitude: 18.5, longitude: -68.4 }
      ] },
      omitted: 1
    }
  ];
  const items = chatsToFullBackupItems({ chats });
  const restored = fullBackupItemsToChatArchives(items, uid);
  assert.equal(restored.length, 2);
  assert.equal(restored[0].conversationId, "dm-family");
  assert.equal(restored[0].messages[0].text, "Hola familia");
  assert.equal(restored[1].conversationId, "dm-friends");
  assert.equal(restored[1].messages.length, 2);
  assert.equal(items.find(item => item.kind === "backup-index").data.conversationCount, 2);
});

test("el paquete multi-chat rechaza conversaciones duplicadas y un índice alterado", () => {
  const chat = { chatName: "Prueba", messages: [
    { sourceId: "m1", mine: true, at: 1700000000000, type: "text", text: "Hola" }
  ] };
  assert.throws(() => chatsToFullBackupItems({ chats: [
    { conversationId: "same", chat }, { conversationId: "same", chat }
  ] }), /duplicada/);
  const items = chatsToFullBackupItems({ chats: [{ conversationId: "one", chat }] });
  items[0].data.conversations[0].messageCount = 99;
  assert.throws(() => fullBackupItemsToChatArchives(items, uid), /índice no coincide/);
});


test("el sobre cifrado conserva dos chats al abrirse y rechaza registros huérfanos", async () => {
  const chats = [
    { conversationId: "dm-one", chat: { chatName: "Uno", messages: [
      { sourceId: "m1", mine: true, at: 1700000000000, type: "text", text: "Primero" }
    ] } },
    { conversationId: "dm-two", chat: { chatName: "Dos", messages: [
      { sourceId: "m2", mine: false, at: 1700000001000, type: "text", text: "Segundo" }
    ] } }
  ];
  const items = chatsToFullBackupItems({ chats });
  const envelope = await sealFullBackup({ uid, password, items, blockBytes: 1024 });
  const opened = await openFullBackup({ envelope, uid, password });
  const archives = fullBackupItemsToChatArchives(opened.items, uid);
  assert.deepEqual(archives.map(chat => chat.chatName), ["Uno", "Dos"]);
  const orphaned = [...items, { id: "message:unknown:x", kind: "direct-message",
    data: { sourceId: "x", mine: true, at: 1700000002000, type: "text", text: "huérfano" } }];
  assert.throws(() => fullBackupItemsToChatArchives(orphaned, uid), /huérfanos/);
});

test("la programación automática permite respaldar todos los chats directos de forma explícita", () => {
  const scheduler = readFileSync(new URL("../klk-backup-schedule.js", import.meta.url), "utf8");
  const archive = readFileSync(new URL("../klk-chat-archive.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="klkBackupScope"/);
  assert.match(html, /<option value="all">Claves y chats directos/);
  assert.match(scheduler, /scope\.value==="all"\?\{mode:"all"/);
  assert.match(scheduler, /scope\.value=isNative\?/);
  assert.match(scheduler, /buildAll\(uid,password,\{\.\.\.record\.chat,checkpoints:/);
  assert.match(archive, /buildAll:async\(uid,password,selection,check\)/);
  assert.match(archive, /inventory\.truncated/);
  assert.match(archive, /maxConversations:250,maxScannedDocuments:5000/);
  assert.match(archive, /totalBytes>15\*1024\*1024/);
});


test("rechaza un registro que cabe solo sin los delimitadores JSON", async () => {
  const item = { id: "boundary", kind: "attachment", data: "" };
  item.data = "x".repeat(2 * 1024 * 1024 - Buffer.byteLength(JSON.stringify(item)));
  await assert.rejects(sealFullBackup({ uid, password, items: [item] }), /bloque cifrado/);
});

test("un registro en el límite real del bloque se recupera íntegro", async () => {
  const item = { id: "boundary-ok", kind: "attachment", data: "" };
  item.data = "x".repeat(2 * 1024 * 1024 - 2 - Buffer.byteLength(JSON.stringify(item)));
  const envelope = await sealFullBackup({ uid, password, items: [item] });
  const opened = await openFullBackup({ envelope, uid, password });
  assert.deepEqual(opened.items, [item]);
});
