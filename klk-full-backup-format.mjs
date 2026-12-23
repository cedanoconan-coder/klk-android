const FORMAT = "klk-full-backup-v1";
const VERSION = 1;
const ITERATIONS = 600000;
const DEFAULT_BLOCK_BYTES = 512 * 1024;
const MAX_BLOCK_BYTES = 2 * 1024 * 1024;
const MAX_ITEM_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 10000;
const MAX_TOTAL_PLAIN_BYTES = 16 * 1024 * 1024;
const MAX_BLOCKS = 256;
const MAX_ENVELOPE_BASE64_CHARS = 24 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function cryptoApi() {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto no está disponible.");
  return globalThis.crypto;
}
function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
function fromBase64(value) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Bloque Base64 inválido.");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
function aadFor(uid, backupId, index) {
  return encoder.encode([FORMAT, VERSION, uid, backupId, index].join(":"));
}
async function deriveKey(password, salt) {
  if (typeof password !== "string" || password.length < 16 || password.length > 256) {
    throw new Error("La frase de recuperación debe tener entre 16 y 256 caracteres.");
  }
  const api = cryptoApi();
  const material = await api.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return api.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
async function sha256(bytes) {
  return toBase64(new Uint8Array(await cryptoApi().subtle.digest("SHA-256", bytes)));
}
function assertItem(item, ids) {
  if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Elemento de respaldo inválido.");
  if (typeof item.id !== "string" || !item.id || item.id.length > 512 || ids.has(item.id)) {
    throw new Error("ID de elemento vacío, demasiado largo o duplicado.");
  }
  if (typeof item.kind !== "string" || !/^[a-z0-9._-]{1,64}$/i.test(item.kind)) throw new Error("Tipo de elemento inválido.");
  ids.add(item.id);
}
async function encryptBlock(key, uid, backupId, index, bytes) {
  const iv = cryptoApi().getRandomValues(new Uint8Array(12));
  const ciphertext = await cryptoApi().subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadFor(uid, backupId, index), tagLength: 128 },
    key,
    bytes
  );
  return { index, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) };
}
async function decryptBlock(key, uid, backupId, block) {
  const iv = fromBase64(block.iv);
  if (iv.length !== 12) throw new Error("Nonce de bloque inválido.");
  return new Uint8Array(await cryptoApi().subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aadFor(uid, backupId, block.index), tagLength: 128 },
    key,
    fromBase64(block.ciphertext)
  ));
}

/**
 * Seals already-authorized, already-decrypted records into an authenticated,
 * account-bound envelope. Callers must never pass credentials or plaintext keys.
 */
export async function sealFullBackup({ uid, password, items, blockBytes = DEFAULT_BLOCK_BYTES, createdAt = Date.now() }) {
  if (typeof uid !== "string" || !uid || uid.length > 256) throw new Error("Cuenta de respaldo inválida.");
  if (!Array.isArray(items)) throw new Error("La lista de elementos debe ser un arreglo.");
  if (!Number.isInteger(blockBytes) || blockBytes < 1024 || blockBytes > MAX_BLOCK_BYTES) throw new Error("Tamaño de bloque fuera de límites.");
  if (!Number.isSafeInteger(createdAt) || createdAt <= 0) throw new Error("Fecha de respaldo inválida.");

  const ids = new Set();
  const groups = [];
  let totalPlainBytes = 0;
  let current = [], currentSize = 2;
  if (items.length > MAX_ITEMS) throw new Error("El respaldo supera el máximo de 10.000 elementos.");
  for (const item of items) {
    assertItem(item, ids);
    let serialized;
    try { serialized = JSON.stringify(item); } catch { throw new Error("Elemento no serializable."); }
    if (serialized === undefined) throw new Error("Elemento no serializable.");
    const bytes = encoder.encode(serialized);
    if (bytes.length > MAX_ITEM_BYTES) throw new Error("Un elemento supera el máximo de 2 MiB.");
    if (bytes.length + 2 > MAX_BLOCK_BYTES) throw new Error("Un elemento no cabe en un bloque cifrado.");
    const addition = bytes.length + (current.length ? 1 : 0);
    if (current.length && currentSize + addition > blockBytes) {
      totalPlainBytes += currentSize;
      groups.push(current); current = []; currentSize = 2;
    }
    current.push(item);
    currentSize += bytes.length + (current.length > 1 ? 1 : 0);
  }
  if (current.length) { totalPlainBytes += currentSize; groups.push(current); }
  if (totalPlainBytes > MAX_TOTAL_PLAIN_BYTES) throw new Error("El respaldo supera el máximo total de 16 MiB.");
  if (groups.length > MAX_BLOCKS) throw new Error("El respaldo supera el máximo de 256 bloques.");

  const api = cryptoApi();
  const backupId = api.randomUUID();
  const salt = api.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const blocks = [], descriptors = [];
  for (let index = 0; index < groups.length; index++) {
    const plain = encoder.encode(JSON.stringify(groups[index]));
    const digest = await sha256(plain);
    const encrypted = await encryptBlock(key, uid, backupId, index, plain);
    blocks.push(encrypted);
    descriptors.push({ index, itemCount: groups[index].length, plainBytes: plain.length, sha256: digest });
    plain.fill(0);
  }
  const manifest = {
    format: FORMAT, version: VERSION, backupId, uid, createdAt,
    itemCount: items.length, blockCount: blocks.length, blocks: descriptors
  };
  const manifestIndex = blocks.length;
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  blocks.push(await encryptBlock(key, uid, backupId, manifestIndex, manifestBytes));
  manifestBytes.fill(0);
  return {
    format: FORMAT, version: VERSION, kdf: "PBKDF2-SHA-256", iterations: ITERATIONS,
    cipher: "AES-256-GCM", salt: toBase64(salt), backupId, manifestIndex, blocks
  };
}

/** Opens and verifies every authenticated block and the encrypted manifest. */
export async function openFullBackup({ envelope, uid, password }) {
  if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION ||
      envelope.kdf !== "PBKDF2-SHA-256" || envelope.iterations !== ITERATIONS ||
      envelope.cipher !== "AES-256-GCM" || typeof envelope.backupId !== "string" ||
      !Array.isArray(envelope.blocks) || envelope.blocks.length < 1 || envelope.blocks.length > MAX_BLOCKS + 1 ||
      !Number.isInteger(envelope.manifestIndex) || envelope.manifestIndex !== envelope.blocks.length - 1) {
    throw new Error("Formato de respaldo KLK no compatible.");
  }
  if (typeof uid !== "string" || !uid || uid.length > 256) throw new Error("Cuenta de restauración inválida.");
  const salt = fromBase64(envelope.salt);
  if (salt.length !== 16) throw new Error("Sal de cifrado inválida.");
  let encodedChars = envelope.salt.length;
  for (let index = 0; index < envelope.blocks.length; index++) {
    const block = envelope.blocks[index];
    if (!block || block.index !== index || typeof block.iv !== "string" ||
        typeof block.ciphertext !== "string" ||
        !/^[A-Za-z0-9+/]{16}$/.test(block.iv) ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(block.ciphertext) ||
        block.ciphertext.length > Math.ceil((MAX_BLOCK_BYTES + 16) / 3) * 4) {
      throw new Error("Bloque cifrado fuera de límites o mal formado.");
    }
    encodedChars += block.iv.length + block.ciphertext.length;
    if (encodedChars > MAX_ENVELOPE_BASE64_CHARS) {
      throw new Error("El archivo cifrado supera el máximo de 24 MiB.");
    }
  }
  const key = await deriveKey(password, salt);
  const seen = new Set(), items = [], verifiedBlocks = [];
  let manifest = null;
  const itemIds = new Set();
  let openedPlainBytes = 0;

  for (let position = 0; position < envelope.blocks.length; position++) {
    const block = envelope.blocks[position];
    if (!block || block.index !== position || seen.has(block.index)) throw new Error("Secuencia de bloques inválida.");
    seen.add(block.index);
    const plain = await decryptBlock(key, uid, envelope.backupId, block);
    let parsed;
    try { parsed = JSON.parse(decoder.decode(plain)); } catch { plain.fill(0); throw new Error("Contenido de bloque ilegible."); }
    if (position === envelope.manifestIndex) manifest = parsed;
    else {
      if (!Array.isArray(parsed)) { plain.fill(0); throw new Error("Bloque de mensajes inválido."); }
      const descriptorBytes = plain;
      const digest = await sha256(descriptorBytes);
      openedPlainBytes += plain.length;
      if (openedPlainBytes > MAX_TOTAL_PLAIN_BYTES || items.length + parsed.length > MAX_ITEMS) {
        plain.fill(0); throw new Error("El respaldo supera los límites de recuperación.");
      }
      for (const item of parsed) {
        assertItem(item, itemIds);
        items.push(item);
      }
      verifiedBlocks.push({ index: position, itemCount: parsed.length, plainBytes: descriptorBytes.length, sha256: digest });
      plain.fill(0);
    }
  }
  if (!manifest || manifest.format !== FORMAT || manifest.version !== VERSION ||
      manifest.backupId !== envelope.backupId || manifest.uid !== uid ||
      !Number.isSafeInteger(manifest.itemCount) || manifest.itemCount > MAX_ITEMS ||
      manifest.itemCount !== items.length || manifest.blockCount !== envelope.manifestIndex ||
      !Array.isArray(manifest.blocks) || manifest.blocks.length !== envelope.manifestIndex) {
    throw new Error("El manifiesto no coincide con los bloques o la cuenta.");
  }
  let total = 0, totalPlainBytes = 0;
  for (let i = 0; i < manifest.blocks.length; i++) {
    const descriptor = manifest.blocks[i];
    if (!descriptor || descriptor.index !== i || !Number.isSafeInteger(descriptor.itemCount) ||
        !Number.isSafeInteger(descriptor.plainBytes) || typeof descriptor.sha256 !== "string") {
      throw new Error("Manifiesto de integridad inválido.");
    }
    const actual = verifiedBlocks[i];
    if (!actual || actual.itemCount !== descriptor.itemCount ||
        actual.plainBytes !== descriptor.plainBytes || actual.sha256 !== descriptor.sha256) {
      throw new Error("La verificación de integridad del bloque falló.");
    }
    total += descriptor.itemCount;
    totalPlainBytes += descriptor.plainBytes;
    if (totalPlainBytes > MAX_TOTAL_PLAIN_BYTES) throw new Error("El respaldo supera el máximo total de 16 MiB.");
  }
  if (total !== items.length) throw new Error("Conteo de elementos inconsistente.");
  return { backupId: envelope.backupId, createdAt: manifest.createdAt, itemCount: items.length, items };
}

export const FULL_BACKUP_FORMAT = Object.freeze({
  format: FORMAT, version: VERSION, iterations: ITERATIONS,
  defaultBlockBytes: DEFAULT_BLOCK_BYTES, maxBlockBytes: MAX_BLOCK_BYTES, maxItemBytes: MAX_ITEM_BYTES,
  maxItems: MAX_ITEMS, maxTotalPlainBytes: MAX_TOTAL_PLAIN_BYTES, maxBlocks: MAX_BLOCKS,
  maxEnvelopeBase64Chars: MAX_ENVELOPE_BASE64_CHARS
});
