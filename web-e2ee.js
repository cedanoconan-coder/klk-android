import {
  initAsync,
  OlmMachine,
  StoreHandle,
  UserId,
  DeviceId,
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

export async function startKlkWebE2EE(user) {
  if (!user || typeof user.uid !== "string" || !user.uid) {
    throw new Error("Inicia sesión para preparar el cifrado de este dispositivo.");
  }
  if (!window.isSecureContext || !window.indexedDB || !window.crypto?.subtle) {
    throw new Error("El cifrado web requiere HTTPS, WebCrypto e IndexedDB.");
  }
  const existing = activeMachines.get(user.uid);
  if (existing) return existing;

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
    store.free();
    throw error;
  }

  const result = {machine, deviceId, store};
  activeMachines.set(user.uid, result);
  return result;
}

export function stopKlkWebE2EE(uid) {
  const active = activeMachines.get(uid);
  if (!active) return;
  activeMachines.delete(uid);
  active.machine.free();
  active.store.free();
}

window.KlkWebE2EE = Object.freeze({
  start: startKlkWebE2EE,
  stop: stopKlkWebE2EE,
  matrixUserId: firebaseMatrixUserId
});

// This deliberately stays disabled until the callable functions are deployed and
// the chat send/receive adapters are enabled together.
window.KLK_E2EE_WEB_ENABLED = false;

