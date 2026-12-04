"use strict";

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue, Timestamp} = require("firebase-admin/firestore");

const DEVICE_ID_RE = /^[A-Za-z0-9_-]{8,80}$/;
const KEY_ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const PUBLIC_KEY_RE = /^[A-Za-z0-9+/_=-]{20,512}$/;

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
  const identityKey = validatePublicKey(data.identityKey, "identityKey");
  const signingKey = validatePublicKey(data.signingKey, "signingKey");

  if (!data.signedPreKey || typeof data.signedPreKey !== "object" || Array.isArray(data.signedPreKey)) {
    throw new HttpsError("invalid-argument", "Falta la clave firmada del dispositivo.");
  }
  const signedPreKeyId = requiredString(data.signedPreKey.keyId, "signedPreKey.keyId", 80, KEY_ID_RE);
  const signedPreKey = validatePublicKey(data.signedPreKey.publicKey, "signedPreKey.publicKey");
  const signedPreKeySignature = validatePublicKey(data.signedPreKey.signature, "signedPreKey.signature");

  const incoming = data.oneTimePreKeys;
  if (!Array.isArray(incoming) || incoming.length > 100) {
    throw new HttpsError("invalid-argument", "Envía entre cero y cien claves de un solo uso.");
  }
  const keys = incoming.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new HttpsError("invalid-argument", "Una clave de un solo uso no tiene el formato correcto.");
    }
    return {
      keyId: requiredString(item.keyId, "oneTimePreKeys.keyId", 80, KEY_ID_RE),
      publicKey: validatePublicKey(item.publicKey, "oneTimePreKeys.publicKey"),
      signature: validatePublicKey(item.signature, "oneTimePreKeys.signature")
    };
  });
  if (new Set(keys.map(item => item.keyId)).size !== keys.length) {
    throw new HttpsError("invalid-argument", "Los identificadores de claves deben ser únicos.");
  }

  const db = getFirestore();
  const ref = deviceRef(db, uid, deviceId);
  await db.runTransaction(async tx => {
    const previous = await tx.get(ref);
    const priorData = previous.data() || {};
    if (priorData.revokedAt) throw new HttpsError("failed-precondition", "Este dispositivo fue revocado. Registra uno nuevo.");
    if (previous.exists && (priorData.identityKey !== identityKey || priorData.signingKey !== signingKey)) {
      throw new HttpsError("failed-precondition", "La identidad criptográfica de este dispositivo no puede cambiar sin una verificación.");
    }
    const keyRefs = keys.map(key => ref.collection("oneTimePreKeys").doc(key.keyId));
    for (const keyRef of keyRefs) {
      if ((await tx.get(keyRef)).exists) throw new HttpsError("already-exists", "Una clave de un solo uso ya fue registrada.");
    }
    tx.set(ref, {
      uid,
      deviceId,
      identityKey,
      signingKey,
      signedPreKey: {keyId: signedPreKeyId, publicKey: signedPreKey, signature: signedPreKeySignature},
      registeredAt: priorData.registeredAt || FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      revokedAt: null
    }, {merge: true});
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index];
      tx.create(keyRefs[index], {
        keyId: key.keyId,
        publicKey: key.publicKey,
        signature: key.signature,
        createdAt: FieldValue.serverTimestamp(),
        claimedAt: null,
        claimedByUid: null,
        claimedByDeviceId: null
      });
    }
  });
    return {ok: true, deviceId, publishedOneTimeKeys: keys.length};
});

exports.listE2EEDevices = onCall(async request => {
  const uid = requireUser(request);
  const {roomType, roomId, peerUid} = validateRoomInput(request.data);
  const db = getFirestore();
  await assertSharedRoom(db, uid, peerUid, roomType, roomId);

  const devices = await db.collection("users").doc(peerUid).collection("e2eeDevices")
    .where("revokedAt", "==", null).get();
  return {
    devices: await Promise.all(devices.docs.map(async doc => {
      const value = doc.data();
      const remaining = await doc.ref.collection("oneTimePreKeys").where("claimedAt", "==", null).count().get();
      return {
        deviceId: doc.id,
        identityKey: value.identityKey,
        signingKey: value.signingKey,
        signedPreKey: value.signedPreKey,
        oneTimeKeyCount: remaining.data().count
      };
    }))
  };
});

exports.claimE2EEOneTimePreKey = onCall(async request => {
  const uid = requireUser(request);
  const data = request.data || {};
  const deviceId = validateDeviceId(data.deviceId);
  const requesterDeviceId = validateDeviceId(data.requesterDeviceId);
  const {roomType, roomId, peerUid} = validateRoomInput(data);
  const db = getFirestore();
  await assertSharedRoom(db, uid, peerUid, roomType, roomId);

  const targetDevice = deviceRef(db, peerUid, deviceId);
  const requesterDevice = deviceRef(db, uid, requesterDeviceId);
  return db.runTransaction(async tx => {
    const requesterSnapshot = await tx.get(requesterDevice);
    if (!requesterSnapshot.exists || requesterSnapshot.data()?.revokedAt) {
      throw new HttpsError("failed-precondition", "Registra este dispositivo antes de reclamar claves.");
    }
    const deviceSnapshot = await tx.get(targetDevice);
    if (!deviceSnapshot.exists || deviceSnapshot.data()?.revokedAt) {
      throw new HttpsError("not-found", "No se encontró un dispositivo activo.");
    }
    const query = targetDevice.collection("oneTimePreKeys")
      .where("claimedAt", "==", null).limit(1);
    const keys = await tx.get(query);
    if (keys.empty) return {oneTimePreKey: null};
    const selected = keys.docs[0];
    tx.update(selected.ref, {
      claimedAt: Timestamp.now(),
      claimedByUid: uid,
      claimedByDeviceId: requesterDeviceId
    });
    return {oneTimePreKey: {keyId: selected.id, publicKey: selected.data().publicKey, signature: selected.data().signature}};
  });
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
    .collection("devices").doc(deviceId).collection("items").doc(id));
  await db.runTransaction(async tx => {
    const snapshots = [];
    for (const ref of refs) snapshots.push(await tx.get(ref));
    for (const snapshot of snapshots) if (snapshot.exists) tx.delete(snapshot.ref);
  });
  return {ok: true, acknowledged: deliveryIds.length};
});
