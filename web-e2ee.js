import {
  initAsync,
  OlmMachine,
  StoreHandle,
  UserId,
  DeviceId,
  RoomId,
  DeviceLists,
  DecryptionSettings,
  EncryptionSettings,
  KeysUploadRequest
} from "@matrix-org/matrix-sdk-crypto-wasm";

const META_DB_VERSION = 1;
const META_STORE = "key-material";
const activeMachines = new Map();
let wasmReady;

function bytesToHex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

function firebaseMatrixUserId(uid) {
  const bytes = new TextEncoder().encode(uid);
  return "@klk" + bytesToHex(bytes) + ":klk.invalid";
}

function openMetaDb(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, META_DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(META_STORE)) {
        request.result.createObjectStore(META_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("No se pudo abrir el almacén criptográfico local."));
    request.onblocked = () => reject(new Error("Cierra las otras pestañas de KLK para inicializar el cifrado."));
  });
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Falló el almacenamiento criptográfico local."));
  });
}

async function loadOrCreateDeviceMaterial(uid) {
  const name = "klk-e2ee-meta-" + bytesToHex(new TextEncoder().encode(uid));
  const db = await openMetaDb(name);
  try {
    const readTx = db.transaction(META_STORE, "readonly");
    const existing = await idbRequest(readTx.objectStore(META_STORE).get("device"));
    if (existing) {
      const raw = await crypto.subtle.decrypt(
        {name: "AES-GCM", iv: existing.iv},
        existing.wrappingKey,
        existing.encryptedStoreKey
      );
      return {deviceId: existing.deviceId, storeKey: new Uint8Array(raw)};
    }

    const deviceId = "K" + bytesToHex(crypto.getRandomValues(new Uint8Array(12))).toUpperCase();
    const storeKey = crypto.getRandomValues(new Uint8Array(32));
    const wrappingKey = await crypto.subtle.generateKey(
      {name: "AES-GCM", length: 256},
      false,
      ["encrypt", "decrypt"]
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encryptedStoreKey = await crypto.subtle.encrypt({name: "AES-GCM", iv}, wrappingKey, storeKey);
    const writeTx = db.transaction(META_STORE, "readwrite");
    writeTx.objectStore(META_STORE).put({deviceId, wrappingKey, iv, encryptedStoreKey}, "device");
    await new Promise((resolve, reject) => {
      writeTx.oncomplete = resolve;
      writeTx.onerror = () => reject(writeTx.error || new Error("No se pudo guardar la identidad criptográfica."));
      writeTx.onabort = () => reject(writeTx.error || new Error("Se canceló el guardado de la identidad criptográfica."));
    });
    return {deviceId, storeKey};
  } finally {
    db.close();
  }
}

async function publishInitialKeys(machine, deviceId) {
  const requests = await machine.outgoingRequests();
  for (const request of requests) {
    if (!(request instanceof KeysUploadRequest)) continue;
    const payload = JSON.parse(request.body);
    const callable = firebase.functions("us-central1").httpsCallable("registerE2EEDevice");
    const result = await callable({
      deviceId,
      deviceKeys: payload.device_keys,
      oneTimeKeys: payload.one_time_keys || {},
      fallbackKeys: payload.fallback_keys || {}
    });
    await machine.markRequestAsSent(request.id, request.type, JSON.stringify(result.data));
  }
}

const startingMachines = new Map();

export async function startKlkWebE2EE(user) {
  if (!user || typeof user.uid !== "string" || !user.uid) {
    throw new Error("Inicia sesión para preparar el cifrado de este dispositivo.");
  }
  if (!window.isSecureContext || !window.indexedDB || !window.crypto?.subtle) {
    throw new Error("El cifrado web requiere HTTPS, WebCrypto e IndexedDB.");
  }
  const existing = activeMachines.get(user.uid);
  if (existing) return existing;
  if (startingMachines.has(user.uid)) return startingMachines.get(user.uid);

  const pending = (async () => {
    if (!wasmReady) wasmReady = initAsync();
    await wasmReady;
    const {deviceId, storeKey} = await loadOrCreateDeviceMaterial(user.uid);
    const storeName = "klk-e2ee-crypto-" + bytesToHex(new TextEncoder().encode(user.uid));
    const store = await StoreHandle.openWithKey(storeName, storeKey);
    storeKey.fill(0);

    let machine;
    try {
      machine = await OlmMachine.initFromStore(
        new UserId(firebaseMatrixUserId(user.uid)),
        new DeviceId(deviceId),
        store
      );
      await publishInitialKeys(machine, deviceId);
    } catch (error) {
      if (machine) machine.close();
      else store.free();
      throw error;
    }

    const result = {machine, deviceId, store};
    activeMachines.set(user.uid, result);
    return result;
  })();
  startingMachines.set(user.uid, pending);
  try {
    return await pending;
  } finally {
    startingMachines.delete(user.uid);
  }
}


let inboxTimer = null;
let inboxContext = null;
let inboxBusy = false;
let inboxStarting = false;
let inboxGeneration = 0;
const roomLocks = new Map();

function callable(name, data) {
  if (!window.firebase?.functions) throw new Error("Firebase Functions no está disponible en esta versión.");
  return window.firebase.functions("us-central1").httpsCallable(name)(data).then(result => result.data);
}

async function matrixRoomIdForConversation(conversationId) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(conversationId));
  return "!klk" + bytesToHex(new Uint8Array(digest)).slice(0, 40) + ":klk.invalid";
}

async function queryDirectDevices(machine, context) {
  const ownUid = firebase.auth().currentUser.uid;
  const uids = [...new Set([ownUid, context.peerUid])];
  const deviceKeys = {};
  for (const peerUid of uids) {
    const result = await callable("listE2EEDevices", {
      roomType: "direct",
      roomId: context.conversationId,
      peerUid
    });
    Object.assign(deviceKeys, result.device_keys || {});
  }
  const userIds = uids.map(uid => new UserId(firebaseMatrixUserId(uid)));
  const request = machine.queryKeysForUsers(userIds);
  await machine.markRequestAsSent(
    request.id,
    request.type,
    JSON.stringify({device_keys: deviceKeys, failures: {}})
  );
  return uids;
}

async function claimDirectSessions(machine, context, uids, deviceId) {
  const userIds = uids.map(uid => new UserId(firebaseMatrixUserId(uid)));
  const request = await machine.getMissingSessions(userIds);
  if (!request) return;
  const body = JSON.parse(request.body);
  const claimMap = body.one_time_keys || {};
  const response = {one_time_keys: {}};
  const ownUid = firebase.auth().currentUser.uid;
  const uidByMatrixId = new Map(uids.map(uid => [firebaseMatrixUserId(uid), uid]));
  for (const [matrixId, devices] of Object.entries(claimMap)) {
    const targetUid = uidByMatrixId.get(matrixId);
    if (!targetUid) throw new Error("La solicitud criptográfica incluyó un usuario ajeno a la conversación.");
    response.one_time_keys[matrixId] = {};
    for (const [targetDeviceId, algorithm] of Object.entries(devices)) {
      const result = await callable("claimE2EEOneTimePreKey", {
        deviceId: targetDeviceId,
        requesterDeviceId: deviceId,
        algorithm: String(algorithm),
        roomType: "direct",
        roomId: context.conversationId,
        peerUid: targetUid
      });
      Object.assign(
        response.one_time_keys[matrixId],
        result.one_time_keys?.[matrixId] || {}
      );
    }
  }
  await machine.markRequestAsSent(request.id, request.type, JSON.stringify(response));
}

async function sendRoomKeyRequests(machine, requests, context, deviceId, uids) {
  const ownUid = firebase.auth().currentUser.uid;
  const uidByMatrixId = new Map(uids.map(uid => [firebaseMatrixUserId(uid), uid]));
  for (const request of requests) {
    if (request.eventType !== "m.room.encrypted") {
      throw new Error("El transporte E2EE solo admite sobres Olm cifrados en esta etapa.");
    }
    const body = JSON.parse(request.body);
    for (const [matrixId, devices] of Object.entries(body.messages || {})) {
      const recipientUid = uidByMatrixId.get(matrixId);
      if (!recipientUid) throw new Error("La distribución de claves intentó salir de la conversación.");
      for (const [recipientDeviceId, content] of Object.entries(devices || {})) {
        await callable("sendE2EEToDevice", {
          senderDeviceId: deviceId,
          recipientDeviceId,
          roomType: "direct",
          roomId: context.conversationId,
          peerUid: recipientUid,
          event: {type: request.eventType, content}
        });
      }
    }
    await machine.markRequestAsSent(request.id, request.type, JSON.stringify({}));
  }
}

async function withDirectRoom(context, operation) {
  const user = firebase.auth().currentUser;
  if (!user || !context?.conversationId || !context?.peerUid || context.peerUid === user.uid) {
    throw new Error("Abre una conversación directa válida para usar el cifrado.");
  }
  const lockKey = user.uid + ":" + context.conversationId;
  const previous = roomLocks.get(lockKey) || Promise.resolve();
  let unlock;
  const current = new Promise(resolve => { unlock = resolve; });
  const queued = previous.then(() => current);
  roomLocks.set(lockKey, queued);
  await previous;
  try {
    const {machine, deviceId} = await startKlkWebE2EE(user);
    const uids = await queryDirectDevices(machine, context);
    await claimDirectSessions(machine, context, uids, deviceId);
    const roomId = new RoomId(await matrixRoomIdForConversation(context.conversationId));
    const userIds = uids.map(uid => new UserId(firebaseMatrixUserId(uid)));
    const requests = await machine.shareRoomKey(roomId, userIds, new EncryptionSettings());
    await sendRoomKeyRequests(machine, requests, context, deviceId, uids);
    return await operation(machine, roomId, {user, deviceId, roomId: String(roomId)});
  } finally {
    unlock();
    if (roomLocks.get(lockKey) === queued) roomLocks.delete(lockKey);
  }
}

export async function encryptDirectText({conversationId, peerUid, text, replyTo}) {
  if (window.KLK_E2EE_WEB_ENABLED !== true) throw new Error("El cifrado web todavía no está habilitado para esta conversación.");
  const content = {
    msgtype: "m.text",
    body: text,
    klkType: "text",
    ...(replyTo ? {replyTo} : {})
  };
  return withDirectRoom({conversationId, peerUid}, async (machine, roomId) => {
    const ciphertext = await machine.encryptRoomEvent(roomId, "m.room.message", JSON.stringify(content));
    return {
      e2eeVersion: 1,
      algorithm: "m.megolm.v1.aes-sha2",
      ciphertext: JSON.parse(ciphertext)
    };
  });
}

export async function decryptDirectMessage({conversationId, messageId, message}) {
  if (!message || message.type !== "encrypted" || message.algorithm !== "m.megolm.v1.aes-sha2") {
    throw new Error("El mensaje cifrado no tiene un formato compatible.");
  }
  const user = firebase.auth().currentUser;
  if (!user || !message.uid) throw new Error("No se pudo identificar el autor del mensaje cifrado.");
  const {machine} = await startKlkWebE2EE(user);
  const createdAt = message.createdAt?.toMillis?.() || Date.now();
  const event = {
    event_id: "$" + messageId,
    room_id: await matrixRoomIdForConversation(conversationId),
    sender: firebaseMatrixUserId(message.uid),
    origin_server_ts: createdAt,
    type: "m.room.encrypted",
    content: message.ciphertext,
    unsigned: {}
  };
  const decrypted = await machine.decryptRoomEvent(
    JSON.stringify(event),
    new RoomId(event.room_id),
    new DecryptionSettings()
  );
  const parsed = JSON.parse(decrypted.event);
  if (parsed.type !== "m.room.message" || parsed.content?.msgtype !== "m.text" || typeof parsed.content.body !== "string") {
    throw new Error("El contenido descifrado no es un mensaje de texto válido.");
  }
  return {
    type: "text",
    text: parsed.content.body,
    ...(parsed.content.replyTo ? {replyTo: parsed.content.replyTo} : {})
  };
}

async function pollDirectInbox(context) {
  if (inboxBusy || !inboxContext || inboxContext.conversationId !== context.conversationId) return;
  const user = firebase.auth().currentUser;
  const active = user && activeMachines.get(user.uid);
  if (!active) return;
  inboxBusy = true;
  try {
    const result = await callable("listE2EEInbox", {deviceId: active.deviceId});
    const items = result.items || [];
    if (!items.length) return;
    const events = items.map(item => ({
      event_id: "$" + item.deliveryId,
      sender: firebaseMatrixUserId(item.fromUid),
      sender_device: item.fromDeviceId,
      type: item.event.type,
      content: item.event.content,
      origin_server_ts: item.createdAt?.toMillis?.() || Date.now(),
      unsigned: {}
    }));
    const deviceLists = new DeviceLists([], []);
    try {
      await active.machine.receiveSyncChangesMsc4186(
        JSON.stringify(events),
        deviceLists,
        new Map(),
        new Set()
      );
    } finally {
      deviceLists.free();
    }
    await callable("ackE2EEInbox", {
      deviceId: active.deviceId,
      deliveryIds: items.map(item => item.deliveryId)
    });
    window.dispatchEvent(new CustomEvent("klk:e2ee-keys-available", {
      detail: {conversationId: context.conversationId}
    }));
  } finally {
    inboxBusy = false;
  }
}

export function startDirectInbox(context) {
  if (inboxContext?.conversationId === context?.conversationId && (inboxTimer || inboxStarting)) return;
  stopDirectInbox();
  inboxContext = context;
  const generation = inboxGeneration;
  inboxStarting = true;
  const begin = async () => {
    try {
      await startKlkWebE2EE(firebase.auth().currentUser);
      if (generation !== inboxGeneration || inboxContext?.conversationId !== context.conversationId) return;
      await pollDirectInbox(context);
      if (generation !== inboxGeneration || inboxContext?.conversationId !== context.conversationId) return;
      inboxTimer = setInterval(() => {
        void pollDirectInbox(context).catch(error => console.warn("Bandeja E2EE temporalmente no disponible:", error));
      }, 5000);
    } finally {
      if (generation === inboxGeneration) inboxStarting = false;
    }
  };
  void begin().catch(error => console.warn("Bandeja E2EE temporalmente no disponible:", error));
}

export function stopDirectInbox() {
  inboxGeneration += 1;
  inboxStarting = false;
  if (inboxTimer) clearInterval(inboxTimer);
  inboxTimer = null;
  inboxContext = null;
}

export function stopKlkWebE2EE(uid) {
  const active = activeMachines.get(uid);
  if (!active) return;
  activeMachines.delete(uid);
  active.machine.close();
}

window.KlkWebE2EE = Object.freeze({
  start: startKlkWebE2EE,
  stop: stopKlkWebE2EE,
  encryptDirectText,
  decryptDirectMessage,
  startDirectInbox,
  stopDirectInbox,
  matrixUserId: firebaseMatrixUserId
});

// This deliberately stays disabled until the callable functions are deployed and
// the chat send/receive adapters are enabled together.
window.KLK_E2EE_WEB_ENABLED = false;

