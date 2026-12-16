const MAX_CIPHERTEXT_BYTES = 64 * 1024;
const TRANSPORT_PATH = "/functions/v1/e2ee-key-transport";

function validDeviceId(value) {
  return typeof value === "string" && /^[A-Za-z0-9._=:-]{1,128}$/.test(value);
}

function requireValue(condition, message) {
  if (!condition) throw new TypeError(message);
}

/**
 * Creates a client for the authenticated E2EE key relay.
 * Pass only the Supabase project URL and publishable/anon key, never a service-role key.
 * Firebase ID tokens authenticate the user for each request and are not persisted here.
 */
export function createE2EEKeyTransport({ supabaseUrl, publishableKey, getFirebaseIdToken, fetchImpl = fetch, requestTimeoutMs = 10000 }) {
  requireValue(typeof supabaseUrl === "string" && /^https:\/\//.test(supabaseUrl), "URL de Supabase no válida.");
  requireValue(typeof publishableKey === "string" && publishableKey.length > 10, "Clave pública de Supabase no válida.");
  requireValue(typeof getFirebaseIdToken === "function", "Falta la función de token Firebase.");

  const endpoint = supabaseUrl.replace(/\/+$/, "") + TRANSPORT_PATH;

  // Back off on upstream quota failures without bypassing authorization.
  let scopeRetryAt = 0;
  let scopeBackoffMs = 0;
  const scopedActions = new Set(["list-device-keys", "claim-one-time-key", "send-to-device", "poll-inbox"]);
  async function call(action, payload = {}) {
    if (scopedActions.has(action) && Date.now() < scopeRetryAt) {
      const error = new Error("Transporte de claves temporalmente ocupado.");
      error.status = 503;
      throw error;
    }
    // Bound the underlying network operation, not just the UI's wait on the
    // serialized crypto queue. A stalled token, fetch or response body must
    // release the queue. Never start a request after the deadline.
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error("Tiempo de espera del transporte de claves agotado.");
        error.code = "KLK_KEY_TRANSPORT_TIMEOUT";
        reject(error);
        controller.abort();
      }, requestTimeoutMs);
    });
    const request = async () => {
      const token = await getFirebaseIdToken();
      if (controller.signal.aborted) throw new Error("Solicitud de claves cancelada.");
      requireValue(typeof token === "string" && token.length > 20, "Inicia sesión para usar las claves de este dispositivo.");
      const response = await fetchImpl(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "apikey": publishableKey,
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({ action, ...payload })
      });
      const result = await response.json().catch(() => ({}));
      if (controller.signal.aborted) throw new Error("Solicitud de claves cancelada.");
      if (!response.ok) {
        const error = new Error(typeof result.error === "string" ? result.error : "No se pudo completar el transporte de claves.");
        error.status = response.status;
        if (scopedActions.has(action) && (response.status === 429 || response.status === 503)) {
          scopeBackoffMs = Math.min(120000, Math.max(10000, scopeBackoffMs * 2));
          scopeRetryAt = Date.now() + scopeBackoffMs;
        }
        throw error;
      }
      if (scopedActions.has(action) && Date.now() >= scopeRetryAt) scopeBackoffMs = 0;
      return result;
    };
    try {
      return await Promise.race([request(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  return Object.freeze({
    registerDevice({ deviceId, deviceKeys }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      requireValue(deviceKeys && typeof deviceKeys === "object", "Faltan las claves públicas firmadas.");
      return call("register-device", { deviceId, deviceKeys });
    },

    listDeviceKeys({ scopeType, scopeId }) {
      requireValue(scopeType === "dm" || scopeType === "group", "Tipo de conversación no válido.");
      requireValue(typeof scopeId === "string" && scopeId.length > 0, "Falta la conversación.");
      return call("list-device-keys", { scopeType, scopeId });
    },

    uploadOneTimeKeys({ deviceId, oneTimeKeys }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      requireValue(oneTimeKeys && typeof oneTimeKeys === "object", "No hay claves de un solo uso.");
      return call("upload-one-time-keys", { deviceId, oneTimeKeys });
    },

    uploadFallbackKey({ deviceId, keyId, keyData }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      requireValue(typeof keyId === "string" && keyData && typeof keyData === "object", "Clave alternativa no válida.");
      return call("upload-fallback-key", { deviceId, keyId, keyData });
    },

    claimOneTimeKey({ scopeType, scopeId, ownerUid, deviceId, claimingDeviceId }) {
      requireValue(validDeviceId(deviceId) && validDeviceId(claimingDeviceId), "Identificador de dispositivo no válido.");
      return call("claim-one-time-key", { scopeType, scopeId, ownerUid, deviceId, claimingDeviceId });
    },

    getKeyCounts({ deviceId }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      return call("get-key-counts", { deviceId });
    },

    sendToDevice({ scopeType, scopeId, senderDeviceId, recipientUid, recipientDeviceId, transactionId, encryptedContent }) {
      requireValue(validDeviceId(senderDeviceId) && validDeviceId(recipientDeviceId), "Identificador de dispositivo no válido.");
      requireValue(typeof transactionId === "string" && transactionId.length > 0 && transactionId.length <= 128, "Identificador de transacción no válido.");
      requireValue(encryptedContent && typeof encryptedContent === "object" &&
        encryptedContent.algorithm === "m.olm.v1.curve25519-aes-sha2" &&
        encryptedContent.ciphertext && typeof encryptedContent.ciphertext === "object" &&
        JSON.stringify(encryptedContent).length <= MAX_CIPHERTEXT_BYTES, "El sobre no es un mensaje Olm cifrado válido.");
      return call("send-to-device", {
        scopeType,
        scopeId,
        senderDeviceId,
        recipientUid,
        recipientDeviceId,
        transactionId,
        eventType: "m.room.encrypted",
        encryptedContent
      });
    },

    pollInbox({ deviceId, limit = 50 }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      return call("poll-inbox", { deviceId, limit });
    },

    acknowledgeInbox({ deviceId, ids }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      requireValue(Array.isArray(ids) && ids.length > 0 && ids.length <= 100, "Lote de confirmación no válido.");
      return call("ack-inbox", { deviceId, ids });
    },

    revokeDevice({ deviceId }) {
      requireValue(validDeviceId(deviceId), "Identificador de dispositivo no válido.");
      return call("revoke-device", { deviceId });
    }
  });
}
