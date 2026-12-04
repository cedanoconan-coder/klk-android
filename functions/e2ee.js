"use strict";

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue, Timestamp} = require("firebase-admin/firestore");

const DEVICE_ID_RE = /^[A-Za-z0-9_-]{8,80}$/;
const KEY_ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const PUBLIC_KEY_RE = /^[A-Za-z0-9+/_=-]{20,512}$/;

const MATRIX_SERVER_NAME = "klk.invalid";

function matrixUserId(uid) {
  return "@klk" + Buffer.from(uid, "utf8").toString("hex") + ":" + MATRIX_SERVER_NAME;
}

function validateMatrixSignatures(signatures, userId, deviceId, fieldName) {
  if (!signatures || typeof signatures !== "object" || Array.isArray(signatures)) {
    throw new HttpsError("invalid-argument", "Faltan las firmas de " + fieldName + ".");
  }
  const own = signatures[userId];
  if (!own || typeof own !== "object" || Array.isArray(own)) {
    throw new HttpsError("invalid-argument", "La firma de " + fieldName + " no pertenece a la identidad del dispositivo.");
  }
  validatePublicKey(own["ed25519:" + deviceId], fieldName + ".signature");
  if (JSON.stringify(signatures).length > 8192) {
    throw new HttpsError("invalid-argument", "Las firmas de " + fieldName + " superan el límite permitido.");
  }
  return signatures;
}

function validateMatrixKeyObject(value, userId, deviceId, fieldName) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !["key", "signatures", "fallback"].includes(key)) ||
      (value.fallback !== undefined && typeof value.fallback !== "boolean")) {
    throw new HttpsError("invalid-argument", "La clave " + fieldName + " no tiene el formato Matrix esperado.");
  }
  return {
    key: validatePublicKey(value.key, fieldName + ".key"),
    signatures: validateMatrixSignatures(value.signatures, userId, deviceId, fieldName)
  };
}

function validateMatrixDeviceKeys(value, uid, deviceId) {
  const userId = matrixUserId(uid);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      value.user_id !== userId || value.device_id !== deviceId ||
      !Array.isArray(value.algorithms) ||
      !value.algorithms.includes("m.olm.v1.curve25519-aes-sha2") ||
      !value.algorithms.includes("m.megolm.v1.aes-sha2") ||
      !value.keys || typeof value.keys !== "object" || Array.isArray(value.keys)) {
    throw new HttpsError("invalid-argument", "Las claves públicas Matrix no corresponden a esta cuenta y dispositivo.");
  }
  const curveKeyId = "curve25519:" + deviceId;
  const signingKeyId = "ed25519:" + deviceId;
  const keys = value.keys;
  if (Object.keys(keys).length !== 2 || !keys[curveKeyId] || !keys[signingKeyId]) {
    throw new HttpsError("invalid-argument", "El dispositivo debe publicar sus claves Curve25519 y Ed25519.");
  }
  validateMatrixSignatures(value.signatures, userId, deviceId, "device_keys");
  const algorithms = [...new Set(value.algorithms.map(item => requiredString(item, "device_keys.algorithms", 128, /^[A-Za-z0-9._-]+$/)))];
  return {
    user_id: userId,
    device_id: deviceId,
    algorithms,
    keys: {[curveKeyId]: validatePublicKey(keys[curveKeyId], curveKeyId), [signingKeyId]: validatePublicKey(keys[signingKeyId], signingKeyId)},
    signatures: value.signatures
  };
}

function matrixUserIdForEvent(uid) {
  return matrixUserId(uid);
}
function requireUser(request) {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Inicia sesión para administrar las claves del dispositivo.");
  return request.auth.uid;
}

function requiredString(value, name, maxLength, pattern) {
  if (typeof value !== "string" || value.length > maxLength || (pattern && !pattern.test(value))) {
    throw new HttpsError("invalid-argument", "El campo " + name + " no tiene un formato válido.");
  }
  return value;
}

function validateDeviceId(value) {
  return requiredString(value, "deviceId", 80, DEVICE_ID_RE);
}

function validatePublicKey(value, name) {
  return requiredString(value, name, 512, PUBLIC_KEY_RE);
}

function validateRoomInput(data) {
  const roomType = data?.roomType;
  if (roomType !== "direct" && roomType !== "group") {
    throw new HttpsError("invalid-argument", "roomType debe ser direct o group.");
  }
  const roomId = requiredString(data?.roomId, "roomId", 128, /^[A-Za-z0-9_-]{1,128}$/);
  const peerUid = requiredString(data?.peerUid, "peerUid", 128, /^[A-Za-z0-9_-]{1,128}$/);
  return {roomType, roomId, peerUid};
}

async function assertSharedRoom(db, uid, peerUid, roomType, roomId) {
  const path = roomType === "direct"
    ? db.collection("conversations").doc(roomId)
    : db.collection("klkGroups").doc(roomId);
  const snapshot = await path.get();
  if (!snapshot.exists) throw new HttpsError("not-found", "No se encontró la conversación.");
  const members = snapshot.data()?.members;
  if (!Array.isArray(members) || !members.includes(uid) || !members.includes(peerUid)) {
    throw new HttpsError("permission-denied", "Ambos usuarios deben pertenecer a la conversación.");
  }
}

function deviceRef(db, uid, deviceId) {
  return db.collection("users").doc(uid).collection("e2eeDevices").doc(deviceId);
}

exports.registerE2EEDevice = onCall(async request => {
  const uid = requireUser(request);
  const data = request.data || {};
  const deviceId = validateDeviceId(data.deviceId);
  const userId = matrixUserId(uid);
  const deviceKeys = data.deviceKeys ? validateMatrixDeviceKeys(data.deviceKeys, uid, deviceId) : null;
  const oneTimeInput = data.oneTimeKeys || {};
  const fallbackInput = data.fallbackKeys || {};
  if (!oneTimeInput || typeof oneTimeInput !== "object" || Array.isArray(oneTimeInput) || Object.keys(oneTimeInput).length > 100) {
    throw new HttpsError("invalid-argument", "Envía hasta cien preclaves firmadas.");
  }
  if (!fallbackInput || typeof fallbackInput !== "object" || Array.isArray(fallbackInput) || Object.keys(fallbackInput).length > 4) {
    throw new HttpsError("invalid-argument", "El número de claves fallback no es válido.");
  }
  const oneTimeKeys = Object.entries(oneTimeInput).map(([keyId, value]) => {
    if (!/^signed_curve25519:[A-Za-z0-9._:-]{1,64}$/.test(keyId)) {
      throw new HttpsError("invalid-argument", "El identificador de preclave no es válido.");
    }
    return {keyId, ...validateMatrixKeyObject(value, userId, deviceId, "one_time_keys." + keyId)};
  });
  const fallbackKeys = Object.entries(fallbackInput).map(([keyId, value]) => {
    if (!/^signed_curve25519:[A-Za-z0-9._:-]{1,64}$/.test(keyId)) {
      throw new HttpsError("invalid-argument", "El identificador de clave fallback no es válido.");
    }
    return {keyId, ...validateMatrixKeyObject(value, userId, deviceId, "fallback_keys." + keyId)};
  });

  const db = getFirestore();
  const ref = deviceRef(db, uid, deviceId);
  await db.runTransaction(async tx => {
    const previous = await tx.get(ref);
    const priorData = previous.data() || {};
    if (priorData.revokedAt) throw new HttpsError("failed-precondition", "Este dispositivo fue revocado. Registra uno nuevo.");
    if (!deviceKeys && !previous.exists) {
      throw new HttpsError("failed-precondition", "Publica las claves de identidad antes de subir preclaves.");
    }
    if (deviceKeys && previous.exists &&
        (priorData.identityKey !== deviceKeys.keys["curve25519:" + deviceId] ||
         priorData.signingKey !== deviceKeys.keys["ed25519:" + deviceId])) {
      throw new HttpsError("failed-precondition", "La identidad criptográfica no puede cambiar sin verificar el dispositivo nuevo.");
    }
    const oneTimeRefs = oneTimeKeys.map(item => ref.collection("oneTimePreKeys").doc(item.keyId));
    const fallbackRefs = fallbackKeys.map(item => ref.collection("fallbackKeys").doc(item.keyId));
    for (const keyRef of [...oneTimeRefs, ...fallbackRefs]) {
      if ((await tx.get(keyRef)).exists) throw new HttpsError("already-exists", "Una clave con ese identificador ya fue registrada.");
    }
    const curveKey = deviceKeys?.keys["curve25519:" + deviceId] || priorData.identityKey;
    const edKey = deviceKeys?.keys["ed25519:" + deviceId] || priorData.signingKey;
    tx.set(ref, {
      uid, deviceId, matrixUserId: userId,
      identityKey: curveKey, signingKey: edKey,
      ...(deviceKeys ? {deviceKeys} : {}),
      registeredAt: priorData.registeredAt || FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      revokedAt: null
    }, {merge: true});
    for (let index = 0; index < oneTimeKeys.length; index++) {
      const item = oneTimeKeys[index];
      tx.create(oneTimeRefs[index], {keyId: item.keyId, key: item.key, signatures: item.signatures, createdAt: FieldValue.serverTimestamp(), claimedAt: null, claimedByUid: null, claimedByDeviceId: null});
    }
    for (let index = 0; index < fallbackKeys.length; index++) {
      const item = fallbackKeys[index];
      tx.create(fallbackRefs[index], {keyId: item.keyId, key: item.key, signatures: item.signatures, createdAt: FieldValue.serverTimestamp(), usedAt: null});
    }
  });

  const [remaining, fallbacks] = await Promise.all([
    ref.collection("oneTimePreKeys").where("claimedAt", "==", null).count().get(),
    ref.collection("fallbackKeys").where("usedAt", "==", null).get()
  ]);
  return {
    one_time_key_counts: {signed_curve25519: remaining.data().count},
    unused_fallback_key_types: fallbacks.empty ? [] : ["signed_curve25519"]
  };
});

exports.listE2EEDevices = onCall(async request => {
  const uid = requireUser(request);
  const {roomType, roomId, peerUid} = validateRoomInput(request.data);
  const db = getFirestore();
  await assertSharedRoom(db, uid, peerUid, roomType, roomId);
  const targetUserId = matrixUserId(peerUid);
  const devices = await db.collection("users").doc(peerUid).collection("e2eeDevices")
    .where("revokedAt", "==", null).get();
  const deviceMap = {};
  for (const doc of devices.docs) {
    const value = doc.data();
    if (value.deviceKeys) deviceMap[doc.id] = value.deviceKeys;
  }
  return {device_keys: {[targetUserId]: deviceMap}, failures: {}};
});

exports.claimE2EEOneTimePreKey = onCall(async request => {
  const uid = requireUser(request);
  const data = request.data || {};
  const deviceId = validateDeviceId(data.deviceId);
  const requesterDeviceId = validateDeviceId(data.requesterDeviceId);
  const algorithm = requiredString(data.algorithm || "signed_curve25519", "algorithm", 64, /^[A-Za-z0-9._-]+$/);
  if (algorithm !== "signed_curve25519") throw new HttpsError("invalid-argument", "Solo se admite signed_curve25519 para esta etapa.");
  const {roomType, roomId, peerUid} = validateRoomInput(data);
  const db = getFirestore();
  await assertSharedRoom(db, uid, peerUid, roomType, roomId);
  const targetDevice = deviceRef(db, peerUid, deviceId);
  const requesterDevice = deviceRef(db, uid, requesterDeviceId);
  const userId = matrixUserId(peerUid);
  const result = await db.runTransaction(async tx => {
    const requesterSnapshot = await tx.get(requesterDevice);
    if (!requesterSnapshot.exists || requesterSnapshot.data()?.revokedAt) {
      throw new HttpsError("failed-precondition", "Registra este dispositivo antes de reclamar claves.");
    }
    const deviceSnapshot = await tx.get(targetDevice);
    if (!deviceSnapshot.exists || deviceSnapshot.data()?.revokedAt) throw new HttpsError("not-found", "No se encontró un dispositivo activo.");
    const oneTimeQuery = targetDevice.collection("oneTimePreKeys").where("claimedAt", "==", null).limit(1);
    const oneTime = await tx.get(oneTimeQuery);
    if (!oneTime.empty) {
      const selected = oneTime.docs[0];
      tx.update(selected.ref, {claimedAt: Timestamp.now(), claimedByUid: uid, claimedByDeviceId: requesterDeviceId});
      return {keyId: selected.id, key: selected.data().key, signatures: selected.data().signatures};
    }
    const fallbackQuery = targetDevice.collection("fallbackKeys").where("usedAt", "==", null).limit(1);
    const fallback = await tx.get(fallbackQuery);
    if (fallback.empty) return null;
    const selected = fallback.docs[0];
    tx.update(selected.ref, {usedAt: Timestamp.now(), usedByUid: uid, usedByDeviceId: requesterDeviceId});
    return {keyId: selected.id, key: selected.data().key, signatures: selected.data().signatures, fallback: true};
  });
  const deviceKeys = result ? {[result.keyId]: {key: result.key, signatures: result.signatures, ...(result.fallback ? {fallback: true} : {})}} : {};
  return {one_time_keys: {[userId]: {[deviceId]: deviceKeys}}};
});
exports.revokeE2EEDevice = onCall(async request => {
  const uid = requireUser(request);
  const deviceId = validateDeviceId(request.data?.deviceId);
  const ref = deviceRef(getFirestore(), uid, deviceId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new HttpsError("not-found", "No se encontró el dispositivo.");
  if (snapshot.data()?.revokedAt) return {ok: true, alreadyRevoked: true};
  await ref.update({revokedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()});
  return {ok: true};
});


function validateEncryptedToDeviceEvent(value, expectedSenderKey, expectedRecipientKey) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !["type", "content"].includes(key))) {
    throw new HttpsError("invalid-argument", "El evento cifrado no tiene el formato correcto.");
  }
  if (value.type !== "m.room.encrypted" || !value.content || typeof value.content !== "object" || Array.isArray(value.content)) {
    throw new HttpsError("invalid-argument", "El canal solo acepta eventos de dispositivo cifrados.");
  }
  const content = value.content;
  const allowedContentKeys = new Set(["algorithm", "sender_key", "ciphertext", "org.matrix.msgid"]);
  if (Object.keys(content).some(key => !allowedContentKeys.has(key))) {
    throw new HttpsError("invalid-argument", "El evento contiene campos que no pertenecen al sobre cifrado.");
  }
  if (content.algorithm !== "m.olm.v1.curve25519-aes-sha2") {
    throw new HttpsError("invalid-argument", "El algoritmo del evento de dispositivo no está permitido.");
  }
  validatePublicKey(content.sender_key, "event.content.sender_key");
  if (content.sender_key !== expectedSenderKey) {
    throw new HttpsError("permission-denied", "La clave emisora no coincide con el dispositivo autenticado.");
  }
  if (!content.ciphertext || typeof content.ciphertext !== "object" || Array.isArray(content.ciphertext)) {
    throw new HttpsError("invalid-argument", "El evento no contiene ciphertext.");
  }
  const recipients = Object.entries(content.ciphertext);
  if (recipients.length !== 1) throw new HttpsError("invalid-argument", "El evento debe dirigirse a un solo dispositivo.");
  const [recipientKey, message] = recipients[0];
  if (recipientKey !== "curve25519:" + expectedRecipientKey ||
      !message || typeof message !== "object" || Array.isArray(message) ||
      Object.keys(message).some(key => !["type", "body"].includes(key)) ||
      ![0, 1].includes(message.type) || typeof message.body !== "string" ||
      !/^[A-Za-z0-9+/_=-]{20,65536}$/.test(message.body)) {
    throw new HttpsError("invalid-argument", "El contenido cifrado del dispositivo no tiene el formato correcto.");
  }
  if (content["org.matrix.msgid"] !== undefined) {
    requiredString(content["org.matrix.msgid"], "event.content.org.matrix.msgid", 128, /^[A-Za-z0-9_-]{1,128}$/);
  }
  const encoded = JSON.stringify({type: value.type, content});
  if (encoded.length > 64 * 1024) throw new HttpsError("invalid-argument", "El evento cifrado supera el límite permitido.");
  return {type: value.type, content};
}
function activeDeviceRef(db, uid, deviceId) {
  return deviceRef(db, uid, deviceId);
}

exports.sendE2EEToDevice = onCall(async request => {
  const uid = requireUser(request);
  const data = request.data || {};
  const senderDeviceId = validateDeviceId(data.senderDeviceId);
  const recipientDeviceId = validateDeviceId(data.recipientDeviceId);
  const {roomType, roomId, peerUid} = validateRoomInput(data);
  const db = getFirestore();

  await assertSharedRoom(db, uid, peerUid, roomType, roomId);
  const senderRef = activeDeviceRef(db, uid, senderDeviceId);
  const recipientRef = activeDeviceRef(db, peerUid, recipientDeviceId);
  const [sender, recipient] = await Promise.all([senderRef.get(), recipientRef.get()]);
  if (!sender.exists || sender.data()?.revokedAt) {
    throw new HttpsError("failed-precondition", "El dispositivo emisor no está registrado o fue revocado.");
  }
  if (!recipient.exists || recipient.data()?.revokedAt) {
    throw new HttpsError("not-found", "El dispositivo destinatario no está disponible.");
  }
  const event = validateEncryptedToDeviceEvent(data.event, sender.data().identityKey, recipient.data().identityKey);

  const itemRef = db.collection("e2eeInbox").doc(peerUid)
    .collection("devices").doc(recipientDeviceId)
    .collection("e2eeInboxItems").doc();
  await itemRef.create({
    roomType,
    roomId,
    fromUid: uid,
    fromDeviceId: senderDeviceId,
    event,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 14 * 24 * 60 * 60 * 1000)
  });
  return {ok: true, deliveryId: itemRef.id};
});

exports.listE2EEInbox = onCall(async request => {
  const uid = requireUser(request);
  const deviceId = validateDeviceId(request.data?.deviceId);
  const db = getFirestore();
  const registered = await activeDeviceRef(db, uid, deviceId).get();
  if (!registered.exists || registered.data()?.revokedAt) {
    throw new HttpsError("failed-precondition", "El dispositivo no está registrado o fue revocado.");
  }

  const items = await db.collection("e2eeInbox").doc(uid)
    .collection("devices").doc(deviceId).collection("e2eeInboxItems")
    .orderBy("createdAt", "asc").limit(50).get();
  const now = Date.now();
  return {
    items: items.docs.filter(doc => {
      const expiry = doc.data().expiresAt;
      return expiry?.toMillis?.() > now;
    }).map(doc => ({deliveryId: doc.id, ...doc.data()}))
  };
});

exports.ackE2EEInbox = onCall(async request => {
  const uid = requireUser(request);
  const deviceId = validateDeviceId(request.data?.deviceId);
  const ids = request.data?.deliveryIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 50) {
    throw new HttpsError("invalid-argument", "Confirma entre una y cincuenta entregas.");
  }
  const deliveryIds = ids.map(id => requiredString(id, "deliveryId", 128, /^[A-Za-z0-9_-]{1,128}$/));
  if (new Set(deliveryIds).size !== deliveryIds.length) {
    throw new HttpsError("invalid-argument", "Las entregas repetidas no son válidas.");
  }

  const db = getFirestore();
  const registered = await activeDeviceRef(db, uid, deviceId).get();
  if (!registered.exists || registered.data()?.revokedAt) {
    throw new HttpsError("failed-precondition", "El dispositivo no está registrado o fue revocado.");
  }
  const refs = deliveryIds.map(id => db.collection("e2eeInbox").doc(uid)
    .collection("devices").doc(deviceId).collection("e2eeInboxItems").doc(id));
  await db.runTransaction(async tx => {
    const snapshots = [];
    for (const ref of refs) snapshots.push(await tx.get(ref));
    for (const snapshot of snapshots) if (snapshot.exists) tx.delete(snapshot.ref);
  });
  return {ok: true, acknowledged: deliveryIds.length};
});
