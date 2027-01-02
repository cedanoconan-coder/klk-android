import { createE2EEOperationQueue } from "./e2ee-operation-queue.mjs";

import {
  initAsync,
  OlmMachine,
  UserId,
  DeviceId,
  DeviceLists,
  RoomId,
  EncryptionSettings,
  EncryptionAlgorithm,
  CollectStrategy,
  LocalTrust,
  DecryptionSettings,
  TrustRequirement,
  RequestType,
  ProcessedToDeviceEventType
} from "./e2ee-crypto-wasm-index.js";

const STORE_PREFIX = "klk-e2ee-crypto-v1";
const DEVICE_STORAGE_PREFIX = "klk-e2ee-device-v1";

function requireValue(condition, message) {
  if (!condition) throw new TypeError(message);
}

function firebaseUidFromMatrixUserId(value) {
  const match = /^@klk_([a-f0-9]{2,240}):klk\.local$/.exec(String(value));
  if (!match || match[1].length % 2 !== 0) throw new Error("La identidad del dispositivo no corresponde a KLK.");
  const bytes = new Uint8Array(match[1].match(/.{2}/g).map((part) => parseInt(part, 16)));
  const uid = new TextDecoder().decode(bytes);
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(uid)) throw new Error("La identidad del dispositivo no corresponde a KLK.");
  return uid;
}

function matrixUserId(uid) {
  requireValue(/^[A-Za-z0-9_-]{1,120}$/.test(uid), "La cuenta de Firebase no es válida.");
  const localpart = Array.from(new TextEncoder().encode(uid), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return "@klk_"+localpart+":klk.local";
}

function currentDeviceId(uid) {
  const key = DEVICE_STORAGE_PREFIX + ":" + uid;
  let value = localStorage.getItem(key);
  if (!value) {
    value = "KLK-" + crypto.randomUUID().replaceAll("-", "").slice(0, 24).toUpperCase();
    localStorage.setItem(key, value);
  }
  requireValue(/^[A-Za-z0-9._=:-]{1,128}$/.test(value), "El identificador local del dispositivo no es válido.");
  return value;
}

function parseJson(value, message) {
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new Error(message);
  }
}

/**
 * Opens Matrix Rust Crypto's OlmMachine with a local, encrypted IndexedDB store.
 * Passphrase management belongs to the platform secure-storage/UI layer; it is
 * deliberately never generated from Firebase credentials or sent to the relay.
 */
export async function createKlkE2EECryptoEngine({
  firebaseUid,
  storePassphrase,
  keyTransport,
  deviceId = currentDeviceId(firebaseUid)
}) {
  requireValue(typeof firebaseUid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(firebaseUid), "Sesión KLK no válida.");
  requireValue(typeof storePassphrase === "string" && storePassphrase.length >= 12, "Desbloquea el almacén cifrado con tu clave local.");
  requireValue(typeof deviceId === "string" && /^[A-Za-z0-9._=:-]{1,128}$/.test(deviceId), "Identificador de dispositivo no válido.");
  requireValue(keyTransport && typeof keyTransport.registerDevice === "function", "No está disponible el transporte de claves.");
  requireValue(typeof DeviceLists === "function", "La versión del motor no admite las listas de dispositivos necesarias.");

  await initAsync();
  const account = matrixUserId(firebaseUid);
  const requestedDeviceId = deviceId;
  const machine = await OlmMachine.initialize(
    new UserId(account),
    new DeviceId(deviceId),
    STORE_PREFIX + ":" + firebaseUid + ":" + deviceId,
    storePassphrase
  );
  // Recover Megolm room keys if an initial to-device share was missed.
  // Forwarding is restricted by Matrix Rust Crypto to verified devices.
  machine.roomKeyRequestsEnabled = false;
  machine.roomKeyForwardingEnabled = false;
  // A restored Rust store is the source of truth for its device identifier.
  // Use that identifier for key registration and every later crypto operation,
  // while still requiring the signed keys to belong to the authenticated user.
  const initializedDeviceId = machine.deviceId;
  try {
    deviceId = initializedDeviceId.toString();
  } finally {
    initializedDeviceId.free();
  }
  requireValue(/^[A-Za-z0-9._=:-]{1,128}$/.test(deviceId),
    "El almacén cifrado devolvió un identificador de dispositivo no válido.");
  // Persist an explicitly rotated device ID only after its fresh encrypted store opens.
  const deviceStorageKey = DEVICE_STORAGE_PREFIX + ":" + firebaseUid;
  if (deviceId === requestedDeviceId && localStorage.getItem(deviceStorageKey) !== requestedDeviceId) {
    localStorage.setItem(deviceStorageKey, requestedDeviceId);
  }

  let closed = false;
  const requestQueue = createE2EEOperationQueue();
  const roomMembers = new Map();
  const roomPreparedAt = new Map();
  const roomQueues = new Map();

  function ensureOpen() {
    if (closed) throw new Error("El motor de cifrado ya está cerrado.");
  }

  async function markSent(request, response) {
    await machine.markRequestAsSent(request.id, request.type, JSON.stringify(response));
  }

  async function processKeysUpload(request) {
    const payload = parseJson(request.body, "La solicitud de claves del motor no es válida.");
    const hasDeviceKeys = Object.prototype.hasOwnProperty.call(payload, "device_keys");
    if (hasDeviceKeys) {
      const publicKeys = payload.device_keys;
      requireValue(publicKeys && typeof publicKeys === "object" && !Array.isArray(publicKeys),
        "La solicitud contiene claves públicas de dispositivo no válidas.");
      requireValue(publicKeys.user_id === account,
        "Las claves públicas de este almacén pertenecen a otra cuenta. No se publicó ninguna clave.");

      // Re-read the Rust store's canonical device ID before registering keys.
      const currentDevice = machine.deviceId;
      try {
        const currentDeviceId = currentDevice.toString();
        requireValue(/^[A-Za-z0-9._=:-]{1,128}$/.test(currentDeviceId),
          "El almacén cifrado devolvió un identificador de dispositivo no válido.");
        deviceId = currentDeviceId;
        localStorage.setItem(DEVICE_STORAGE_PREFIX + ":" + firebaseUid, deviceId);
      } finally {
        if (currentDevice && typeof currentDevice.free === "function") currentDevice.free();
      }
      requireValue(typeof publicKeys.device_id === "string" && publicKeys.device_id === deviceId,
        "El identificador de las claves firmadas no coincide con el almacén local. No se publicó ninguna clave.");
      await keyTransport.registerDevice({ deviceId, deviceKeys: publicKeys });
    }
    // Matrix may omit device_keys on later key uploads that only replenish
    // one-time/fallback keys; the initial signed identity was registered above.

    const oneTimeKeys = payload.one_time_keys || {};
    if (Object.keys(oneTimeKeys).length) {
      await keyTransport.uploadOneTimeKeys({ deviceId, oneTimeKeys });
    }
    const fallbackKeys = payload.fallback_keys || {};
    for (const [keyId, keyData] of Object.entries(fallbackKeys)) {
      await keyTransport.uploadFallbackKey({ deviceId, keyId, keyData });
    }
    const counts = await keyTransport.getKeyCounts({ deviceId });
    return { one_time_key_counts: counts.one_time_key_counts || {} };
  }

  async function processKeysQuery(request, scope, directory) {
    requireValue(scope && (scope.scopeType === "dm" || scope.scopeType === "group") && scope.scopeId,
      "La consulta de dispositivos necesita el chat o grupo activo.");
    const requested = parseJson(request.body, "La consulta de dispositivos del motor no es válida.");
    const requestedUsers = Object.keys(requested.device_keys || {});
    const available = directory ?? await keyTransport.listDeviceKeys(scope);
    const result = {};
    for (const matrixId of requestedUsers) {
      const uid = firebaseUidFromMatrixUserId(matrixId);
      if (available.device_keys?.[uid]) result[matrixId] = available.device_keys[uid];
    }
    return { device_keys: result, failures: {} };
  }

  // Only independent relay calls run together. Drain in-flight calls even on
  // failure before releasing the machine queue or invalidating a session.
  async function relayToDevices(jobs) {
    for (let i = 0; i < jobs.length; i += 4) {
      const batch = await Promise.allSettled(jobs.slice(i, i + 4).map(job => job()));
      const failure = batch.find(result => result.status === "rejected");
      if (failure) throw failure.reason;
    }
  }

  async function processKeysClaim(request, scope) {
    requireValue(scope && (scope.scopeType === "dm" || scope.scopeType === "group") && scope.scopeId,
      "La reclamación de claves necesita el chat o grupo activo.");
    const requested = parseJson(request.body, "La solicitud de claves de sesión no es válida.");
    const oneTimeKeys = {};
    const jobs = [];
    const targets = requested.one_time_keys || {};
    for (const [matrixId, devices] of Object.entries(targets)) {
      const uid = firebaseUidFromMatrixUserId(matrixId);
      oneTimeKeys[matrixId] = {};
      for (const [targetDeviceId, algorithm] of Object.entries(devices || {})) {
        requireValue(algorithm === "signed_curve25519", "El motor pidió un algoritmo de clave no admitido.");
        jobs.push(async () => {
          const result = await keyTransport.claimOneTimeKey({
            scopeType: scope.scopeType,
            scopeId: scope.scopeId,
            ownerUid: uid,
            deviceId: targetDeviceId,
            claimingDeviceId: deviceId
          });
          if (result.one_time_key) {
            oneTimeKeys[matrixId][targetDeviceId] = {
              [result.one_time_key.key_id]: result.one_time_key.key_data
            };
          }
        });
      }
    }
    await relayToDevices(jobs);
    return { one_time_keys: oneTimeKeys };
  }

  async function processToDevice(request, scope, allowedGroupRecipients) {
    requireValue(scope && (scope.scopeType === "dm" || scope.scopeType === "group") && scope.scopeId,
      "El envío entre dispositivos necesita el chat o grupo activo.");
    // KLK intentionally keeps new messages encrypted but does not recover old room
    // history. Relay only Olm-encrypted key shares; discard unsupported control
    // events left in the local queue so they cannot block verification or new chats.
    if (request.event_type !== "m.room.encrypted") return {};
    const payload = parseJson(request.body, "El sobre entre dispositivos no es válido.");
    const jobs = [];
    const recipients = payload.messages || {};
    if (scope.scopeType === "group") {
      requireValue(allowedGroupRecipients instanceof Set, "No se verificaron los destinatarios de las claves del grupo.");
      for (const [matrixId, devices] of Object.entries(recipients)) {
        const uid = firebaseUidFromMatrixUserId(matrixId);
        for (const recipientDeviceId of Object.keys(devices || {})) {
          requireValue(allowedGroupRecipients.has(uid + ":" + recipientDeviceId),
            "El motor intentó compartir una clave con un dispositivo de grupo no verificado.");
        }
      }
    }
    for (const [matrixId, devices] of Object.entries(recipients)) {
      const recipientUid = firebaseUidFromMatrixUserId(matrixId);
      for (const [recipientDeviceId, encryptedContent] of Object.entries(devices || {})) {
        jobs.push(async () => {
          await keyTransport.sendToDevice({
            scopeType: scope.scopeType,
            scopeId: scope.scopeId,
            senderDeviceId: deviceId,
            recipientUid,
            recipientDeviceId,
            transactionId: request.id,
            encryptedContent
          });
        });
      }
    }
    await relayToDevices(jobs);
    return {};
  }

  async function dispatchRequest(request, scope, directory, allowedGroupRecipients) {
    let response;
    switch (request.type) {
      case RequestType.KeysUpload:
        response = await processKeysUpload(request);
        break;
      case RequestType.KeysQuery:
        response = await processKeysQuery(request, scope, directory);
        break;
      case RequestType.KeysClaim:
        response = await processKeysClaim(request, scope);
        break;
      case RequestType.ToDevice:
        response = await processToDevice(request, scope, allowedGroupRecipients);
        break;
      default:
        throw new Error("El motor generó una operación aún no implementada; se detuvo sin descartarla.");
    }
    await markSent(request, response);
    return response;
  }

  function flushOutgoingRequests(scope, directory) {
    return requestQueue.run(async () => {
      ensureOpen();
      const requests = await machine.outgoingRequests();
      const results = [];
      for (const request of requests) {
        try {
          // Initial key publication has no conversation context. Keep scoped
          // requests queued until a chat/group is active, without acknowledging
          // them to the crypto machine.
          if (!scope && request.type !== RequestType.KeysUpload) {
            results.push({ deferred: true, type: request.type });
            continue;
          }
          results.push(await dispatchRequest(request, scope, directory));
        } finally {
          if (typeof request.free === "function") request.free();
        }
      }
      return results;
    });
  }

  async function publishInitialKeys() {
    ensureOpen();
    await flushOutgoingRequests(null);
    return keyTransport.getKeyCounts({ deviceId });
  }

  // Slow inbox polling must not occupy the exclusive OlmMachine queue.
  // Serialize polls through acknowledgement to avoid processing a page twice.
  const inboxQueue = createE2EEOperationQueue();
  async function pollInbox({ limit = 50, scope = null } = {}) {
    if (shutdownRequested) throw new Error("El motor de cifrado ya está cerrándose.");
    ensureOpen();
    const [page, counts] = await Promise.all([
      keyTransport.pollInbox({ deviceId, limit }),
      keyTransport.getKeyCounts({ deviceId })
    ]);
    if (shutdownRequested) throw new Error("El motor de cifrado ya está cerrándose.");
    return machineOperationQueue.run(() => processToDeviceInbox(page, counts, scope));
  }

  async function processToDeviceInbox(page, counts, scope) {
    ensureOpen();
    const inboxEvents = page.events || [];
    const oneTimeCounts = new Map([
      ["signed_curve25519", Number(counts.one_time_key_counts?.signed_curve25519 || 0)]
    ]);
    const unusedFallback = new Set(counts.unused_fallback_key_types || []);
    let processedCount = 0;
    let deferredCount = 0;

    // Process one envelope at a time. The relay can contain events from several
    // conversations, and Matrix may return UTD/invalid results without throwing.
    // Keeping each request scoped to its row also prevents cross-chat replies.
    for (const row of inboxEvents) {
      requireValue((row.scope_type === "dm" || row.scope_type === "group") &&
        typeof row.scope_id === "string" && row.scope_id.length > 0 &&
        typeof row.id === "string" && row.id.length > 0,
        "La bandeja contiene una clave sin una conversación válida.");
      const rowScope = { scopeType: row.scope_type, scopeId: row.scope_id };
      const event = {
        type: row.event_type,
        sender: matrixUserId(row.sender_uid),
        content: row.encrypted_content
      };
      const changedDevices = new DeviceLists();
      let processed = [];
      try {
        processed = await machine.receiveSyncChangesMsc4186(
          JSON.stringify([event]),
          changedDevices,
          oneTimeCounts,
          unusedFallback
        );
        processedCount += processed.length;
        await flushOutgoingRequests(rowScope);

        const decrypted = processed.length === 1 &&
          processed[0]?.type === ProcessedToDeviceEventType.Decrypted;
        if (decrypted) {
          await keyTransport.acknowledgeInbox({ deviceId, ids: [row.id] });
        } else {
          // Keep UTD/invalid envelopes in the relay for another pass instead of
          // acknowledging and permanently losing a room key.
          deferredCount++;
        }
      } finally {
        for (const item of processed) {
          if (item && typeof item.free === "function") item.free();
        }
        changedDevices.free();
      }
    }

    // Preserve the scoped flush when there are no new inbox events.
    if (inboxEvents.length === 0) await flushOutgoingRequests(scope);
    return { processedCount, deferredCount };
  }
  function withRoomLock(key, operation) {
    const previous = roomQueues.get(key) || Promise.resolve();
    const current = previous.then(operation, operation);
    const tail = current.catch(() => {});
    roomQueues.set(key, tail);
    return current.finally(() => {
      if (roomQueues.get(key) === tail) roomQueues.delete(key);
    });
  }

  async function createRoomId(scope) {
    requireValue(scope && (scope.scopeType === "dm" || scope.scopeType === "group") &&
      typeof scope.scopeId === "string" && scope.scopeId.length > 0, "Conversación o grupo no válido.");
    const input = new TextEncoder().encode("klk-e2ee-room-v1|" + scope.scopeType + "|" + scope.scopeId);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
    const localpart = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return new RoomId("!klk_" + localpart + ":klk.local");
  }

  function normalizeMembers(scope, memberUids) {
    requireValue(scope && (scope.scopeType === "dm" || scope.scopeType === "group"),
      "Tipo de conversación no válido.");
    requireValue(Array.isArray(memberUids), "Falta la lista actual de participantes.");
    const members = [...new Set(memberUids)];
    const validCount = scope.scopeType === "dm"
      ? members.length === 2
      : members.length >= 2 && members.length <= 50;
    requireValue(validCount && members.includes(firebaseUid),
      "La lista de participantes de la conversación no es válida.");
    for (const uid of members) matrixUserId(uid);
    return members.sort();
  }

  async function assertTrustedParticipants(memberUids) {
    for (const uid of memberUids) {
      const user = new UserId(matrixUserId(uid));
      let userDevices;
      try {
        userDevices = await machine.getUserDevices(user);
        const devices = userDevices.devices();
        try {
          const active = devices.filter((device) => !device.isDeleted());
          if (!active.length) {
            throw new Error("Falta un dispositivo E2EE activo en este chat. KLK registra tus claves automáticamente al iniciar sesión; el contacto debe abrir KLK una vez para registrar las suyas.");
          }
          // KLK encrypts to every active device by default. Comparing the safety
          // code remains optional and adds identity verification against key substitution.
        } finally {
          devices.forEach((device) => device.free());
        }
      } finally {
        if (userDevices) userDevices.free();
        user.free();
      }
    }
  }

  async function collectConversationDevices(scope, memberUids) {
    const members = normalizeMembers(scope, memberUids);
    const membership = await keyTransport.listDeviceKeys(scope);
    const authorizedMembers = Array.isArray(membership.member_uids) ? [...membership.member_uids].sort() : [];
    requireValue(authorizedMembers.length === members.length &&
      authorizedMembers.every((uid, index) => uid === members[index]),
      "La lista de participantes del chat cambió. Actualiza la conversación antes de verificar.");
    const trackedUsers = members.map((uid) => new UserId(matrixUserId(uid)));
    await machine.updateTrackedUsers(trackedUsers);
    if (scope.scopeType === "group") await flushOutgoingRequests(null);
    else await flushOutgoingRequests(scope);
    const queryUsers = members.map((uid) => new UserId(matrixUserId(uid)));
    const query = machine.queryKeysForUsers(queryUsers);
    try {
      await dispatchRequest(query, scope);
    } finally {
      if (typeof query.free === "function") query.free();
    }
    return await snapshotConversationDevices(members);
  }

  async function snapshotConversationDevices(members) {
    const result = [];
    try {
      for (const uid of members) {
        const user = new UserId(matrixUserId(uid));
        let userDevices;
        try {
          userDevices = await machine.getUserDevices(user);
          const devices = userDevices.devices();
          let activeDeviceCount = 0;
          try {
            for (const device of devices) {
              let id, curve, ed;
              try {
                if (device.isDeleted()) continue;
                activeDeviceCount++;
                id = device.deviceId;
                curve = device.curve25519Key;
                ed = device.ed25519Key;
                const deviceIdText = String(id);
                const curve25519 = curve?.toBase64();
                const ed25519 = ed?.toBase64();
                requireValue(curve25519 && ed25519, "Un dispositivo no publicó claves de identidad completas.");
                // Keep only primitive key data. WASM Device handles are scoped to
                // this user-device collection and must not escape its lifetime.
                result.push({ uid, deviceId: deviceIdText, curve25519, ed25519 });
              } finally {
                if (id && typeof id.free === "function") id.free();
                if (curve && typeof curve.free === "function") curve.free();
                if (ed && typeof ed.free === "function") ed.free();
                if (device && typeof device.free === "function") device.free();
              }
            }
          } finally {
            // Each WASM device wrapper is released before its parent collection.
          }
          requireValue(activeDeviceCount > 0, "Cada participante debe tener al menos un dispositivo E2EE activo.");
        } finally {
          if (userDevices) userDevices.free();
          user.free();
        }
      }
      requireValue(result.length > 0, "No se encontraron dispositivos cifrados activos.");
      return result;
    } catch (error) {
      throw error;
    }
  }

  function verificationCodeForDevices(devices, scope) {
    const canonical = devices
      .map(({ uid, deviceId, curve25519, ed25519 }) => [uid, deviceId, curve25519, ed25519].join("|"))
      .sort()
      .join("\n");
    const domain = scope?.scopeType === "group" ? "klk-group-device-verification-v1\n" + JSON.stringify(scope.scopeId) + "\n" : "klk-device-verification-v1\n";
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(domain + canonical))
      .then((digest) => Array.from(new Uint8Array(digest).slice(0, 16),
        (byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join("").match(/.{4}/g).join(" "));
  }

  async function getConversationVerificationCode({ scope, memberUids }) {
    ensureOpen();
    const devices = await collectConversationDevices(scope, memberUids);
    try {
      return await verificationCodeForDevices(devices, scope);
    } finally {
      // Entries contain only copied key strings, never WASM object handles.
    }
  }

  async function verifyConversationDevices({ scope, memberUids, expectedCode }) {
    ensureOpen();
    requireValue(typeof expectedCode === "string", "Confirma el código que comparaste con el otro teléfono.");
    const members = normalizeMembers(scope, memberUids);
    const devices = await collectConversationDevices(scope, members);
    if (scope.scopeType === "group") return verifyGroupDevices(scope, members, devices, expectedCode);
    const actual = await verificationCodeForDevices(devices);
    const normalize = (value) => value.replace(/[^a-f0-9]/gi, "").toUpperCase();
    requireValue(normalize(expectedCode) === normalize(actual),
      "El código no coincide con el de los otros dispositivos. No se verificó ninguno.");

    let verifiedCount = 0;
    for (const uid of members) {
      const deviceIds = [];
      const listingUser = new UserId(matrixUserId(uid));
      let userDevices;
      try {
        userDevices = await machine.getUserDevices(listingUser);
        const listedDevices = userDevices.devices();
        for (const listedDevice of listedDevices) {
          let listedId;
          try {
            if (listedDevice.isDeleted()) continue;
            listedId = listedDevice.deviceId;
            deviceIds.push(String(listedId));
          } finally {
            if (listedId && typeof listedId.free === "function") listedId.free();
            if (listedDevice && typeof listedDevice.free === "function") listedDevice.free();
          }
        }
      } catch (error) {
        if (error && typeof error === "object") error.klkE2EEStage = error.klkE2EEStage || "leer dispositivos para verificar";
        throw error;
      } finally {
        if (userDevices && typeof userDevices.free === "function") userDevices.free();
        if (typeof listingUser.free === "function") listingUser.free();
      }

      for (const deviceIdText of deviceIds) {
        // getUserDevices and getDevice each receive their own WASM-owned IDs.
        // Never reuse a wrapper across async Rust calls.
        const lookupUser = new UserId(matrixUserId(uid));
        const lookupId = new DeviceId(deviceIdText);
        let device;
        try {
          device = await machine.getDevice(lookupUser, lookupId);
          if (!device || device.isDeleted()) continue;
          const isCurrentDevice = uid === firebaseUid && deviceIdText === deviceId;
          if (isCurrentDevice || device.isCrossSigningTrusted() || device.isLocallyTrusted()) continue;
          await device.setLocalTrust(LocalTrust.Verified);
          verifiedCount++;
        } catch (error) {
          if (error && typeof error === "object") {
            error.klkE2EEStage = error.klkE2EEStage || "marcar como confiable un dispositivo verificado";
          }
          throw error;
        } finally {
          if (device && typeof device.free === "function") device.free();
          if (typeof lookupId.free === "function") lookupId.free();
          if (typeof lookupUser.free === "function") lookupUser.free();
        }
      }
    }
    return { verifiedCount, code: actual };
  }

  function normalizeGroupCode(code) {
    return typeof code === "string" ? code.replace(/ /g, "").toUpperCase() : "";
  }
  function groupVerificationStorageKey(scope) {
    return "klk-e2ee-group-verified-v1:" + firebaseUid + ":" + deviceId + ":" + scope.scopeId;
  }
  function readGroupVerification(scope) {
    try {
      const saved = JSON.parse(localStorage.getItem(groupVerificationStorageKey(scope)));
      return /^[A-F0-9]{32}$/.test(saved?.code) && Array.isArray(saved.devices) ? saved : null;
    } catch { return null; }
  }
  function requireGroupVerification(scope, approvedDeviceCode) {
    const code = normalizeGroupCode(approvedDeviceCode);
    requireValue(/^[A-F0-9]{32}$/.test(code) && readGroupVerification(scope)?.code === code,
      "Compara y verifica el código de todos los dispositivos del grupo antes de enviar.");
    return code;
  }
  async function verifyGroupDevices(scope, members, devices, expectedCode) {
    const code = normalizeGroupCode(expectedCode);
    requireValue(/^[A-F0-9]{32}$/.test(code) && code === normalizeGroupCode(await verificationCodeForDevices(devices, scope)),
      "El código del grupo no coincide; no se confió en ningún dispositivo nuevo.");
    // Trust only IDs AND public keys from the reviewed snapshot, not a freshly
    // enumerated set. A different key on the same ID must never be trusted.
    const set = [];
    try {
      for (const expected of devices) {
        const u = new UserId(matrixUserId(expected.uid)), id = new DeviceId(expected.deviceId);
        let device, curve, ed;
        try {
          device = await machine.getDevice(u, id);
          requireValue(device && !device.isDeleted(), "Cambió un dispositivo del grupo.");
          curve = device.curve25519Key; ed = device.ed25519Key;
          requireValue(curve?.toBase64() === expected.curve25519 && ed?.toBase64() === expected.ed25519,
            "Cambió la identidad de un dispositivo del grupo.");
          set.push(expected);
        } finally { curve?.free(); ed?.free(); device?.free(); id.free(); u.free(); }
      }
      requireValue(code === normalizeGroupCode(await verificationCodeForDevices(await snapshotConversationDevices(members), scope)),
        "Cambió la lista de dispositivos del grupo.");
      for (const expected of set) {
        const u = new UserId(matrixUserId(expected.uid)), id = new DeviceId(expected.deviceId);
        let device, curve, ed;
        try {
          device = await machine.getDevice(u, id);
          requireValue(device && !device.isDeleted(), "Cambió un dispositivo del grupo.");
          curve = device.curve25519Key; ed = device.ed25519Key;
          requireValue(curve?.toBase64() === expected.curve25519 && ed?.toBase64() === expected.ed25519,
            "Cambió la identidad de un dispositivo del grupo.");
          if (!(expected.uid === firebaseUid && expected.deviceId === deviceId)) await device.setLocalTrust(LocalTrust.Verified);
        } finally { curve?.free(); ed?.free(); device?.free(); id.free(); u.free(); }
      }
      requireValue(code === normalizeGroupCode(await verificationCodeForDevices(await snapshotConversationDevices(members), scope)),
        "Cambió la lista de dispositivos del grupo.");
      localStorage.setItem(groupVerificationStorageKey(scope), JSON.stringify({ code, devices: set }));
      return { verifiedCount: set.length, code: expectedCode };
    } catch (error) {
      localStorage.removeItem(groupVerificationStorageKey(scope));
      throw error;
    }
  }
  async function assertGroupDevicesCurrent(scope, members, directory, approvedDeviceCode) {
    const code = requireGroupVerification(scope, approvedDeviceCode);
    // Do not use cached trust or depend on the server to judge the cryptography.
    const devices = await snapshotConversationDevices(members);
    requireValue(code === normalizeGroupCode(await verificationCodeForDevices(devices, scope)),
      "Cambió la lista de dispositivos del grupo. Verifica el nuevo código.");
    const recipients = new Set();
    for (const expected of devices) {
      const published = directory.device_keys?.[expected.uid]?.[expected.deviceId];
      requireValue(published?.keys?.["curve25519:" + expected.deviceId] === expected.curve25519 &&
        published?.keys?.["ed25519:" + expected.deviceId] === expected.ed25519,
        "No coinciden las claves del dispositivo con el directorio del grupo.");
      const u = new UserId(matrixUserId(expected.uid)), id = new DeviceId(expected.deviceId);
      let device, curve, ed;
      try {
        device = await machine.getDevice(u, id);
        requireValue(device && !device.isDeleted(), "Falta un dispositivo del grupo.");
        curve = device.curve25519Key; ed = device.ed25519Key;
        requireValue(curve?.toBase64() === expected.curve25519 && ed?.toBase64() === expected.ed25519 &&
          ((expected.uid === firebaseUid && expected.deviceId === deviceId) || device.isLocallyTrusted()),
          "Un dispositivo del grupo no fue verificado.");
      } finally { curve?.free(); ed?.free(); device?.free(); id.free(); u.free(); }
      recipients.add(expected.uid + ":" + expected.deviceId);
    }
    for (const uid of members) {
      const ids = Object.keys(directory.device_keys?.[uid] || {});
      requireValue(ids.length === devices.filter(item => item.uid === uid).length &&
        ids.every(id => recipients.has(uid + ":" + id)), "Cambió el directorio de dispositivos del grupo.");
    }
    return recipients;
  }
  async function prepareRoom({ scope, memberUids, rotate = false, forceRefresh = false, approvedDeviceCode }) {
    ensureOpen();
    const members = normalizeMembers(scope, memberUids);
    const group = scope.scopeType === "group";
    if (group) { requireGroupVerification(scope, approvedDeviceCode); rotate = true; forceRefresh = true; }
    const room = await createRoomId(scope);
    const roomKey = String(room);
    return await withRoomLock(roomKey, async () => {
      let stage = "preparar la sesión del chat";
      try {
        const priorMembers = roomMembers.get(roomKey);
        const membershipChanged = priorMembers && priorMembers.join("|") !== members.join("|");
        const preparedAt = roomPreparedAt.get(roomKey) || 0;
        if (!rotate && !forceRefresh && priorMembers && !membershipChanged && Date.now() - preparedAt < 5 * 60 * 1000) return roomKey;
        const membership = await keyTransport.listDeviceKeys(scope);
        const authorizedMembers = Array.isArray(membership.member_uids) ? [...membership.member_uids].sort() : [];
        requireValue(authorizedMembers.length === members.length &&
          authorizedMembers.every((uid, index) => uid === members[index]),
          "La lista de participantes del chat cambió. Actualiza la conversación antes de cifrar.");
        if (rotate || membershipChanged) {
          stage = "rotar la sesión del chat";
          await machine.invalidateGroupSession(room);
        }

        stage = "actualizar los dispositivos participantes";
        const trackedUsers = members.map((uid) => new UserId(matrixUserId(uid)));
        await machine.updateTrackedUsers(trackedUsers);

        stage = "publicar solicitudes de claves pendientes";
        // The relay returns both members and device keys. Use this verified
        // response only for this preparation, never across rooms or retries.
        if (group) await flushOutgoingRequests(null);
        else await flushOutgoingRequests(scope, membership);

        stage = "consultar las claves de los dispositivos";
        const queryUsers = members.map((uid) => new UserId(matrixUserId(uid)));
        const keyQuery = machine.queryKeysForUsers(queryUsers);
        try {
          await dispatchRequest(keyQuery, scope, membership);
        } finally {
          if (typeof keyQuery.free === "function") keyQuery.free();
        }

        stage = "reclamar sesiones de cifrado";
        const sessionUsers = members.map((uid) => new UserId(matrixUserId(uid)));
        const claim = await machine.getMissingSessions(sessionUsers);
        if (claim) {
          try {
            await dispatchRequest(claim, scope);
          } finally {
            if (typeof claim.free === "function") claim.free();
          }
        }

        stage = "comprobar dispositivos confiables";
        await assertTrustedParticipants(members);
        const allowedGroupRecipients = group ? await assertGroupDevicesCurrent(scope, members, membership, approvedDeviceCode) : null;

        const shareUsers = members.map((uid) => new UserId(matrixUserId(uid)));
        const settings = new EncryptionSettings();
        try {
          settings.algorithm = EncryptionAlgorithm.MegolmV1AesSha2;
          // The settings object owns the strategy after assignment. Do not free
          // a second wrapper here; wasm-bindgen may have moved it into settings.
          settings.sharingStrategy = group ? CollectStrategy.onlyTrustedDevices() : CollectStrategy.allDevices();

          stage = "compartir la clave de la conversación";
          const requests = await machine.shareRoomKey(room, shareUsers, settings);
          try {
            for (const request of requests) {
              try {
                stage = "enviar una clave cifrada al dispositivo";
                await dispatchRequest(request, scope, undefined, allowedGroupRecipients);
              } finally {
                if (typeof request.free === "function") request.free();
              }
            }
          } catch (error) {
            const failedStage = stage;
            try {
              await machine.invalidateGroupSession(room);
            } catch {
              // Preserve the original send failure for diagnostics.
            }
            if (error && typeof error === "object") error.klkE2EEStage = error.klkE2EEStage || failedStage;
            throw error;
          }
        } finally {
          settings.free();
        }

        roomMembers.set(roomKey, members);
        roomPreparedAt.set(roomKey, Date.now());
        return roomKey;
      } catch (error) {
        roomPreparedAt.delete(roomKey);
        if (error && typeof error === "object") error.klkE2EEStage = error.klkE2EEStage || stage;
        throw error;
      } finally {
        room.free();
      }
    });
  }

  // Rotate before each outgoing event. DMs retain the existing device policy;
  // pilot groups share exclusively with the manually verified device set.
  async function encryptRoomContent({ scope, memberUids, eventType = "com.klk.message", content, rotate = true, approvedDeviceCode }) {
    requireValue(typeof eventType === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(eventType), "Tipo de contenido no válido.");
    requireValue(content && typeof content === "object" && !Array.isArray(content), "El contenido del mensaje no es válido.");
    const plaintext = JSON.stringify(content);
    requireValue(plaintext.length <= 256 * 1024, "El contenido cifrado supera el límite permitido.");
    await prepareRoom({ scope, memberUids, rotate, approvedDeviceCode });
    const room = await createRoomId(scope);
    try {
      const encrypted = await machine.encryptRoomEvent(room, eventType, plaintext);
      const encryptedContent = parseJson(encrypted, "El motor no devolvió un sobre cifrado válido.");
      requireValue(encryptedContent.algorithm === "m.megolm.v1.aes-sha2", "El motor devolvió un algoritmo no admitido.");
      return {
        protocol: "klk-e2ee-v1",
        room_id: String(room),
        event_type: "m.room.encrypted",
        content: encryptedContent
      };
    } finally {
      room.free();
    }
  }


  function bytesToBase64(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }

  function base64ToBytes(value, message) {
    requireValue(typeof value === "string" && value.length <= 128, message);
    try {
      const binary = atob(value);
      return Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch {
      throw new Error(message);
    }
  }

  /**
   * Encrypts a file with a fresh AES-256-GCM key, then encrypts that key and
   * non-sensitive file metadata inside the room's Megolm event. Only ciphertext
   * bytes are returned for upload; the server never receives the AES key.
   */
  async function klkEncryptedVideoThumbnail(file,mimeType){
    if(!String(mimeType||"").startsWith("video/")||typeof document==="undefined"||typeof URL.createObjectURL!=="function")return "";
    let video,url,timer;
    try{
      video=document.createElement("video");video.muted=true;video.playsInline=true;video.preload="auto";url=URL.createObjectURL(file);
      const ready=new Promise(resolve=>{video.onloadeddata=()=>resolve(true);video.onerror=()=>resolve(false);timer=setTimeout(()=>resolve(false),1200);});
      video.src=url;if(!await ready||!video.videoWidth||!video.videoHeight)return "";
      const canvas=document.createElement("canvas"),scale=Math.min(1,180/Math.max(video.videoWidth,video.videoHeight));
      canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
      const ctx=canvas.getContext("2d");if(!ctx)return "";ctx.drawImage(video,0,0,canvas.width,canvas.height);
      const thumbnail=canvas.toDataURL("image/jpeg",.45);
      return thumbnail.length<=9000&&thumbnail.startsWith("data:image/jpeg;base64,")?thumbnail:"";
    }catch{return "";}finally{clearTimeout(timer);if(video){video.onloadeddata=null;video.onerror=null;video.removeAttribute("src");try{video.load();}catch{}}if(url)URL.revokeObjectURL(url);}
  }
  async function encryptAttachment({ scope, memberUids, file, metadata = {}, rotate = false, approvedDeviceCode }) {
    ensureOpen();
    requireValue(file && typeof file.arrayBuffer === "function" && Number.isSafeInteger(file.size),
      "El archivo seleccionado no es válido.");
    requireValue(file.size > 0 && file.size <= 20 * 1024 * 1024,
      "El archivo cifrado debe pesar entre 1 byte y 20 MB.");
    if (scope?.scopeType === "group") requireGroupVerification(scope, approvedDeviceCode);
    const plaintext = new Uint8Array(await file.arrayBuffer());
    const keyBytes = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    try {
      const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt"]);
      const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", plaintext));
      const safeMetadata = {
        name: typeof metadata.name === "string" ? metadata.name.slice(0, 255) : "archivo",
        mimeType: typeof metadata.mimeType === "string" ? metadata.mimeType.slice(0, 128) : "application/octet-stream",
        size: plaintext.byteLength,
        ...(Number.isFinite(metadata.duration) && metadata.duration >= 0 ? { duration: metadata.duration } : {}),
        ...(typeof metadata.caption === "string" && metadata.caption.trim() ? { caption: metadata.caption.trim().slice(0, 500) } : {})
      };
      const thumbnail=await klkEncryptedVideoThumbnail(file,safeMetadata.mimeType);
      const keyEnvelope = await encryptRoomContent({
        scope,
        memberUids,
        eventType: "com.klk.attachment",
        content: {
          version: 1,
          algorithm: "AES-256-GCM",
          key: bytesToBase64(keyBytes),
          iv: bytesToBase64(iv),
          sha256: bytesToBase64(digest),
          ...safeMetadata,
          ...(thumbnail?{thumbnail}:{})
        },
        rotate,
        approvedDeviceCode
      });
      return {
        blob: new Blob([ciphertext], { type: "application/octet-stream" }),
        encryptedContent: keyEnvelope,
        ciphertextSize: ciphertext.byteLength,
        metadata: { ...safeMetadata, mimeType: "application/octet-stream" }
      };
    } finally {
      keyBytes.fill(0);
      plaintext.fill(0);
    }
  }

  async function decryptAttachment({ scope, senderUid, encryptedContent, ciphertext, eventId, originServerTs }) {
    ensureOpen();
    requireValue(ciphertext && typeof ciphertext.arrayBuffer === "function" &&
      Number.isSafeInteger(ciphertext.size) && ciphertext.size >= 16 && ciphertext.size <= 21 * 1024 * 1024,
      "El archivo cifrado no es válido o supera el límite.");
    const decryptedEvent = await decryptRoomContent({ scope, senderUid, encryptedContent, eventId, originServerTs });
    const { payload, senderDevice } = decryptedEvent;
    requireValue(decryptedEvent.eventType === "com.klk.attachment" &&
      payload.version === 1 && payload.algorithm === "AES-256-GCM" &&
      Number.isSafeInteger(payload.size) && payload.size > 0 && payload.size <= 20 * 1024 * 1024,
      "Los metadatos del archivo cifrado no son válidos.");
    const keyBytes = base64ToBytes(payload.key, "La clave del archivo está dañada.");
    const iv = base64ToBytes(payload.iv, "El vector del archivo está dañado.");
    const expectedDigest = base64ToBytes(payload.sha256, "La huella del archivo está dañada.");
    requireValue(keyBytes.length === 32 && iv.length === 12 && expectedDigest.length === 32,
      "Los parámetros de cifrado del archivo no son válidos.");
    let plaintext;
    try {
      const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
      plaintext = new Uint8Array(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        key,
        await ciphertext.arrayBuffer()
      ));
      requireValue(plaintext.byteLength === payload.size, "El tamaño del archivo descifrado no coincide.");
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", plaintext));
      requireValue(digest.every((value, index) => value === expectedDigest[index]),
        "La huella del archivo descifrado no coincide.");
      const blob = new Blob([plaintext], { type: payload.mimeType || "application/octet-stream" });
      return {
        blob,
        senderDevice,
        metadata: {
          name: typeof payload.name === "string" ? payload.name : "archivo",
          mimeType: typeof payload.mimeType === "string" ? payload.mimeType : "application/octet-stream",
          size: payload.size,
          ...(Number.isFinite(payload.duration) ? { duration: payload.duration } : {}),
          ...(typeof payload.caption === "string" ? { caption: payload.caption.slice(0, 500) } : {})
        }
      };
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new Error("No se pudo autenticar o descifrar el archivo.");
    } finally {
      keyBytes.fill(0);
      if (plaintext) plaintext.fill(0);
    }
  }

  async function decryptRoomContent({ scope, senderUid, encryptedContent, eventId, originServerTs }) {
    ensureOpen();
    let stage = "validar el sobre Megolm";
    requireValue(encryptedContent && typeof encryptedContent === "object" &&
      encryptedContent.algorithm === "m.megolm.v1.aes-sha2" &&
      JSON.stringify(encryptedContent).length <= 256 * 1024, "El mensaje no contiene un sobre Megolm válido.");
    const room = await createRoomId(scope);
    const settings = new DecryptionSettings(TrustRequirement.Untrusted);
    try {
      const firestoreId = typeof eventId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(eventId)
        ? eventId
        : crypto.randomUUID().replaceAll("-", "");
      const timestamp = Number.isSafeInteger(originServerTs) && originServerTs >= 0
        ? originServerTs
        : Date.now();
      const event = {
        type: "m.room.encrypted",
        room_id: String(room),
        event_id: "$klk_" + firestoreId + ":klk.local",
        origin_server_ts: timestamp,
        sender: matrixUserId(senderUid),
        content: encryptedContent,
        unsigned: {}
      };
      stage = "descifrar con la clave de sala";
      const decrypted = await machine.decryptRoomEvent(JSON.stringify(event), room, settings);
      const senderDevice = decrypted.senderDevice;
      let senderUser = null, senderDeviceObject = null;
      try {
        requireValue(senderDevice, "El mensaje cifrado no identifica un dispositivo de origen.");
        stage = "localizar la identidad del dispositivo emisor";
        senderUser = new UserId(matrixUserId(senderUid));
        senderDeviceObject = await machine.getDevice(senderUser, senderDevice);
        requireValue(senderDeviceObject && !senderDeviceObject.isDeleted(),
          "El mensaje procede de un dispositivo que ya no está registrado.");
        if (scope.scopeType === "group") {
          const verified = readGroupVerification(scope);
          requireValue(verified && verified.code === normalizeGroupCode(await verificationCodeForDevices(verified.devices, scope)) &&
            verified.devices.some(item => item.uid === senderUid && item.deviceId === String(senderDevice) &&
              item.curve25519 === decrypted.senderCurve25519Key && item.ed25519 === decrypted.senderClaimedEd25519Key) &&
            ((senderUid === firebaseUid && String(senderDevice) === deviceId) || senderDeviceObject.isLocallyTrusted()),
            "El dispositivo emisor no fue verificado para este grupo.");
        }
        stage = "comparar las claves de identidad del emisor";
        const curveKey = senderDeviceObject.curve25519Key;
        const edKey = senderDeviceObject.ed25519Key;
        try {
          requireValue(curveKey?.toBase64() === decrypted.senderCurve25519Key,
            "La clave Curve25519 del emisor no coincide con la identidad verificada.");
          requireValue(typeof decrypted.senderClaimedEd25519Key === "string" &&
            edKey?.toBase64() === decrypted.senderClaimedEd25519Key,
            "La clave Ed25519 del emisor falta o no coincide con la identidad verificada.");
        } finally {
          if (curveKey && typeof curveKey.free === "function") curveKey.free();
          if (edKey && typeof edKey.free === "function") edKey.free();
        }
        stage = "comprobar continuidad de identidad del emisor";
        // First-use trust is not manual verification. Keep the identity pinned
        // locally and reject subsequent substitutions of the same device ID.
        const pinKey = "klk-e2ee-peer-v1:" + firebaseUid + ":" + deviceId + ":" + senderUid + ":" + String(senderDevice);
        const identity = JSON.stringify([decrypted.senderCurve25519Key, decrypted.senderClaimedEd25519Key]);
        const previousIdentity = localStorage.getItem(pinKey);
        requireValue(previousIdentity === null || previousIdentity === identity,
          "Cambió la identidad de seguridad del dispositivo emisor. Comprueba su código de seguridad.");
        if (previousIdentity === null) localStorage.setItem(pinKey, identity);
        stage = "validar el evento descifrado";
        const decryptedEvent = parseJson(decrypted.event, "El evento descifrado no es JSON válido.");
        requireValue(typeof decryptedEvent.type === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(decryptedEvent.type),
          "El evento descifrado no tiene un tipo válido.");
        requireValue(decryptedEvent.content && typeof decryptedEvent.content === "object" &&
          !Array.isArray(decryptedEvent.content), "El evento descifrado no tiene contenido válido.");
        return {
          eventType: decryptedEvent.type,
          payload: decryptedEvent.content,
          senderDevice: senderDevice ? String(senderDevice) : null
        };
      } finally {
        if (senderDeviceObject) senderDeviceObject.free();
        if (senderUser) senderUser.free();
        if (senderDevice && typeof senderDevice.free === "function") senderDevice.free();
        decrypted.free();
      }
    } catch (error) {
      if (error && typeof error === "object") error.klkE2EEStage = error.klkE2EEStage || stage;
      throw error;
    } finally {
      settings.free();
      room.free();
    }
  }

  async function deriveRecoveryKey(passphrase, salt) {
    requireValue(typeof passphrase === "string" && passphrase.length >= 16 && passphrase.length <= 256,
      "Usa una frase de respaldo de al menos 16 caracteres.");
    const passwordBytes = new TextEncoder().encode(passphrase);
    const passwordKey = await crypto.subtle.importKey("raw", passwordBytes, "PBKDF2", false, ["deriveKey"]);
    passwordBytes.fill(0);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
      passwordKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function exportEncryptedRoomKeyBackup(passphrase) {
    ensureOpen();
    requireValue(typeof machine.exportRoomKeys === "function", "Esta versión del motor no permite exportar claves de mensajes.");
    const exported = await machine.exportRoomKeys(() => true);
    const plaintext = new TextEncoder().encode(JSON.stringify({
      format: "klk-e2ee-room-keys-v1",
      userId: account,
      roomKeys: exported
    }));
    requireValue(plaintext.byteLength <= 20 * 1024 * 1024, "La copia de claves supera el límite de 20 MB.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    try {
      const key = await deriveRecoveryKey(passphrase, salt);
      const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
      return JSON.stringify({
        format: "klk-e2ee-recovery-v1",
        kdf: "PBKDF2-SHA-256",
        iterations: 600000,
        salt: bytesToBase64(salt),
        cipher: "AES-256-GCM",
        iv: bytesToBase64(iv),
        ciphertext: bytesToBase64(ciphertext)
      });
    } finally {
      plaintext.fill(0);
      salt.fill(0);
      iv.fill(0);
    }
  }

  async function importEncryptedRoomKeyBackup(passphrase, backupJson) {
    ensureOpen();
    requireValue(typeof machine.importExportedRoomKeys === "function", "Esta versión del motor no permite recuperar claves de mensajes.");
    requireValue(typeof backupJson === "string" && backupJson.length <= 30 * 1024 * 1024,
      "El archivo de respaldo no es válido o supera 30 MB.");
    let backup;
    try { backup = JSON.parse(backupJson); } catch { throw new Error("El archivo de respaldo no es JSON válido."); }
    requireValue(backup && backup.format === "klk-e2ee-recovery-v1" &&
      backup.kdf === "PBKDF2-SHA-256" && backup.iterations === 600000 &&
      backup.cipher === "AES-256-GCM", "El formato de respaldo no está admitido.");
    const decode = (value, maxLength, message) => {
      requireValue(typeof value === "string" && value.length > 0 && value.length <= maxLength, message);
      try { return Uint8Array.from(atob(value), (character) => character.charCodeAt(0)); }
      catch { throw new Error(message); }
    };
    const salt = decode(backup.salt, 64, "La sal de la copia está dañada.");
    const iv = decode(backup.iv, 64, "El vector de la copia está dañado.");
    const ciphertext = decode(backup.ciphertext, 28 * 1024 * 1024, "El contenido de la copia está dañado.");
    requireValue(salt.length === 16 && iv.length === 12 && ciphertext.length >= 16,
      "Los parámetros de la copia no son válidos.");
    let plaintext;
    try {
      const key = await deriveRecoveryKey(passphrase, salt);
      plaintext = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext));
      const payload = parseJson(new TextDecoder().decode(plaintext), "La copia no contiene claves válidas.");
      requireValue(payload.format === "klk-e2ee-room-keys-v1" && payload.userId === account &&
        typeof payload.roomKeys === "string" && payload.roomKeys.length <= 20 * 1024 * 1024,
        "La copia no pertenece a esta cuenta o no es válida.");
      const imported = await machine.importExportedRoomKeys(payload.roomKeys, () => {});
      try { return true; } finally { if (imported && typeof imported.free === "function") imported.free(); }
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new Error("No se pudo abrir la copia. Revisa la frase y que el archivo sea de esta cuenta.");
    } finally {
      salt.fill(0);
      iv.fill(0);
      ciphertext.fill(0);
      if (plaintext) plaintext.fill(0);
    }
  }

  function identity() {
    ensureOpen();
    const keys = machine.identityKeys;
    try {
      return {
        user_id: account,
        device_id: deviceId,
        curve25519: keys.curve25519.toBase64(),
        ed25519: keys.ed25519.toBase64()
      };
    } finally {
      keys.free();
    }
  }

  const machineOperationQueue = createE2EEOperationQueue();
  let shutdownRequested = false;
  let closePromise = null;

  function wrap(operation) {
    return (...args) => {
      if (shutdownRequested) return Promise.reject(new Error("El motor de cifrado ya está cerrándose."));
      return machineOperationQueue.run(() => operation(...args));
    };
  }

  return Object.freeze({
    userId: account,
    deviceId,
    groupVerificationVersion: 1,
    identity: wrap(identity),
    publishInitialKeys: wrap(publishInitialKeys),
    flushOutgoingRequests: wrap(scope => flushOutgoingRequests(scope)),
    processToDeviceInbox: options => inboxQueue.run(() => pollInbox(options)),
    prepareRoom: wrap(prepareRoom),
    getConversationVerificationCode: wrap(getConversationVerificationCode),
    verifyConversationDevices: wrap(verifyConversationDevices),
    encryptRoomContent: wrap(encryptRoomContent),
    decryptRoomContent: wrap(decryptRoomContent),
    encryptAttachment: wrap(encryptAttachment),
    decryptAttachment: wrap(decryptAttachment),
    exportEncryptedRoomKeyBackup: wrap(exportEncryptedRoomKeyBackup),
    importEncryptedRoomKeyBackup: wrap(importEncryptedRoomKeyBackup),
    close() {
      if (closePromise) return closePromise;
      shutdownRequested = true;
      closePromise = machineOperationQueue.run(async () => {
        closed = true;
        await machine.close();
      });
      return closePromise;
    }
  });
}
