import {
  initAsync,
  OlmMachine,
  UserId,
  DeviceId,
  Curve25519PublicKey,
  HpkeRecipientChannel,
  HpkeSenderChannel
} from "./vendor/matrix-sdk-crypto-wasm/index.mjs";

const STORE_NAME = "klk-e2ee-prototype-v1";
const SYNTHETIC_USER_ID = "@klk-prototype:example.invalid";
const DEVICE_ID_KEY = "klk-e2ee-prototype-device-v1";
const PAIR_PROTOCOL = "klk-hpke-smoke-v1";
const AAD_HELLO = new TextEncoder().encode("KLK isolated HPKE demo / hello / v1");
const AAD_REPLY = new TextEncoder().encode("KLK isolated HPKE demo / reply / v1");
const AAD_MESSAGE = new TextEncoder().encode("KLK isolated HPKE demo / message / v1");

const openButton = document.querySelector("#openStore");
const closeButton = document.querySelector("#closeStore");
const passphraseInput = document.querySelector("#storePassphrase");
const statusNode = document.querySelector("#status");
const deviceNode = document.querySelector("#deviceId");
const curveNode = document.querySelector("#curveKey");
const edNode = document.querySelector("#edKey");

const pair = {
  recipient: null,
  senderUnidirectional: null,
  recipientUnidirectional: null,
  senderEstablished: null,
  recipientEstablished: null,
  wasmPromise: null
};
const pairNodes = {
  createInvite: document.querySelector("#pairCreateInvite"),
  publicKey: document.querySelector("#pairPublicKey"),
  remotePublicKey: document.querySelector("#pairRemotePublicKey"),
  helloText: document.querySelector("#pairHelloText"),
  createHello: document.querySelector("#pairCreateHello"),
  helloPacket: document.querySelector("#pairHelloPacket"),
  incomingHello: document.querySelector("#pairIncomingHello"),
  acceptHello: document.querySelector("#pairAcceptHello"),
  decryptedHello: document.querySelector("#pairDecryptedHello"),
  replyText: document.querySelector("#pairReplyText"),
  createReply: document.querySelector("#pairCreateReply"),
  replyPacket: document.querySelector("#pairReplyPacket"),
  incomingReply: document.querySelector("#pairIncomingReply"),
  finishHandshake: document.querySelector("#pairFinishHandshake"),
  checkCode: document.querySelector("#pairCheckCode"),
  checkConfirmed: document.querySelector("#pairCheckConfirmed"),
  messageText: document.querySelector("#pairMessageText"),
  sealMessage: document.querySelector("#pairSealMessage"),
  messagePacket: document.querySelector("#pairMessagePacket"),
  incomingMessage: document.querySelector("#pairIncomingMessage"),
  openMessage: document.querySelector("#pairOpenMessage"),
  decryptedMessage: document.querySelector("#pairDecryptedMessage"),
  status: document.querySelector("#pairStatus"),
  reset: document.querySelector("#pairReset")
};

let machine = null;
let busy = false;

function deviceId() {
  let value = localStorage.getItem(DEVICE_ID_KEY);
  if (!value) {
    value = "KLK-WEB-" + crypto.randomUUID().replaceAll("-", "").slice(0, 24).toUpperCase();
    localStorage.setItem(DEVICE_ID_KEY, value);
  }
  return value;
}

function showStatus(message, isError = false) {
  statusNode.textContent = message;
  statusNode.style.color = isError ? "#a32626" : "#075e54";
}

function showPairStatus(message, isError = false) {
  pairNodes.status.textContent = message;
  pairNodes.status.style.color = isError ? "#a32626" : "#075e54";
}

function setBusy(value) {
  busy = value;
  openButton.disabled = value || Boolean(machine);
  closeButton.disabled = value || !machine;
  passphraseInput.disabled = value || Boolean(machine);
}

function clearPublicData() {
  deviceNode.textContent = "—";
  curveNode.textContent = "—";
  edNode.textContent = "—";
}

function ensureWasm() {
  if (!pair.wasmPromise) pair.wasmPromise = initAsync();
  return pair.wasmPromise;
}

function parsePacket(raw, expectedStep) {
  if (raw.length > 12000) throw new Error("Paquete demasiado grande.");
  const packet = JSON.parse(raw);
  if (
    !packet ||
    packet.protocol !== PAIR_PROTOCOL ||
    packet.step !== expectedStep ||
    typeof packet.payload !== "string" ||
    packet.payload.length < 1 ||
    packet.payload.length > 10000
  ) {
    throw new Error("El paquete no corresponde a esta etapa de la prueba.");
  }
  return packet.payload;
}

function writePacket(node, step, payload) {
  node.value = JSON.stringify({ protocol: PAIR_PROTOCOL, step, payload });
}

function currentCheckCode(channel) {
  const code = channel.checkCode;
  try {
    return String(code.to_digit()).padStart(2, "0");
  } finally {
    code.free();
  }
}

function updatePairButtons() {
  const confirmed = pairNodes.checkConfirmed.checked;
  const anyEstablished = Boolean(pair.senderEstablished || pair.recipientEstablished);
  pairNodes.checkConfirmed.disabled = !anyEstablished;
  pairNodes.sealMessage.disabled = !confirmed || !anyEstablished;
  pairNodes.openMessage.disabled = !confirmed || !anyEstablished;
}

function showCheckCode(channel) {
  pairNodes.checkCode.textContent =
    "Código de comprobación HPKE de prueba: " + currentCheckCode(channel) +
    ". Compáralo por un canal independiente.";
  updatePairButtons();
}

function clearPairObjects() {
  for (const key of [
    "senderEstablished",
    "recipientEstablished",
    "senderUnidirectional",
    "recipientUnidirectional",
    "recipient"
  ]) {
    const value = pair[key];
    if (value) {
      try { value.free(); } catch (_) {}
      pair[key] = null;
    }
  }
}

function resetPair(clearFields = true) {
  clearPairObjects();
  pairNodes.checkConfirmed.checked = false;
  pairNodes.checkCode.textContent = "";
  pairNodes.decryptedHello.textContent = "";
  pairNodes.decryptedMessage.textContent = "";
  if (clearFields) {
    for (const key of [
      "publicKey", "remotePublicKey", "helloPacket", "incomingHello",
      "replyPacket", "incomingReply", "messageText", "messagePacket", "incomingMessage"
    ]) pairNodes[key].value = "";
  }
  showPairStatus("Canal cerrado. Ningún dato se envía a un servidor.");
  updatePairButtons();
}

function withPairAction(action) {
  return async () => {
    try {
      await ensureWasm();
      await action();
    } catch (error) {
      showPairStatus(
        "No se pudo completar esta etapa. Verifica que copiaste el paquete correcto y reinicia la prueba.",
        true
      );
      console.error("Isolated HPKE demo step failed:", error);
    }
  };
}

pairNodes.createInvite.addEventListener("click", withPairAction(async () => {
  resetPair(false);
  pair.recipient = new HpkeRecipientChannel();
  pairNodes.publicKey.value = pair.recipient.publicKey.toBase64();
  showPairStatus("Invitación temporal creada en este dispositivo. Comparte solo la clave pública.");
}));

pairNodes.createHello.addEventListener("click", withPairAction(async () => {
  if (pair.senderUnidirectional || pair.senderEstablished) resetPair(false);
  const publicKeyText = pairNodes.remotePublicKey.value.trim();
  if (!publicKeyText || publicKeyText.length > 128) throw new Error("Clave pública no válida.");
  const remoteKey = new Curve25519PublicKey(publicKeyText);
  const sender = new HpkeSenderChannel();
  try {
    const result = sender.establishChannel(
      remoteKey,
      pairNodes.helloText.value.slice(0, 160),
      AAD_HELLO
    );
    pair.senderUnidirectional = result.channel;
    writePacket(pairNodes.helloPacket, "hello", result.message);
  } finally {
    remoteKey.free();
    sender.free();
  }
  showPairStatus("Saludo cifrado preparado localmente. Transfiere el paquete a A.");
}));

pairNodes.acceptHello.addEventListener("click", withPairAction(async () => {
  if (!pair.recipient) throw new Error("Primero crea una invitación en A.");
  const ciphertext = parsePacket(pairNodes.incomingHello.value.trim(), "hello");
  const result = pair.recipient.establishChannel(ciphertext, AAD_HELLO);
  pair.recipientUnidirectional = result.channel;
  pairNodes.decryptedHello.textContent = "Saludo descifrado en A: " + result.message;
  pair.recipient.free();
  pair.recipient = null;
  showPairStatus("Saludo abierto en A. La respuesta solo se cifra para el canal temporal.");
}));

pairNodes.createReply.addEventListener("click", withPairAction(async () => {
  if (!pair.recipientUnidirectional) throw new Error("Aún no se ha abierto el saludo.");
  if (pair.recipientEstablished) pair.recipientEstablished.free();
  const result = pair.recipientUnidirectional.establishBidirectionalChannel(
    pairNodes.replyText.value.slice(0, 160),
    AAD_REPLY
  );
  pair.recipientEstablished = result.channel;
  writePacket(pairNodes.replyPacket, "reply", result.initialResponse);
  pairNodes.recipientUnidirectional = null;
  showCheckCode(pair.recipientEstablished);
  showPairStatus("Respuesta cifrada preparada en A. Transfiérela a B para completar el canal.");
}));

pairNodes.finishHandshake.addEventListener("click", withPairAction(async () => {
  if (!pair.senderUnidirectional) throw new Error("B aún no ha creado el saludo.");
  const ciphertext = parsePacket(pairNodes.incomingReply.value.trim(), "reply");
  const result = pair.senderUnidirectional.establishBidirectionalChannel(ciphertext, AAD_REPLY);
  pair.senderEstablished = result.channel;
  pair.senderUnidirectional.free();
  pair.senderUnidirectional = null;
  pairNodes.decryptedHello.textContent =
    "Respuesta descifrada en B: " + result.initialResponse;
  showCheckCode(pair.senderEstablished);
  showPairStatus("Canal HPKE temporal establecido en B. Compara ambos códigos antes de continuar.");
}));

pairNodes.checkConfirmed.addEventListener("change", () => {
  updatePairButtons();
  if (pairNodes.checkConfirmed.checked) {
    showPairStatus("Confirmación manual marcada. Esta casilla no verifica el código automáticamente.");
  }
});

pairNodes.sealMessage.addEventListener("click", () => {
  try {
    if (!pairNodes.checkConfirmed.checked) throw new Error("Confirma primero el código.");
    const channel = pair.senderEstablished || pair.recipientEstablished;
    if (!channel) throw new Error("No hay canal establecido.");
    const plaintext = pairNodes.messageText.value;
    if (!plaintext || plaintext.length > 500) throw new Error("Escribe un texto de prueba de hasta 500 caracteres.");
    writePacket(pairNodes.messagePacket, "message", channel.seal(plaintext, AAD_MESSAGE));
    showPairStatus("Texto de prueba cifrado localmente. Copia el paquete al otro dispositivo.");
  } catch (error) {
    showPairStatus("No se pudo cifrar el texto de prueba.", true);
  }
});

pairNodes.openMessage.addEventListener("click", () => {
  try {
    if (!pairNodes.checkConfirmed.checked) throw new Error("Confirma primero el código.");
    const channel = pair.senderEstablished || pair.recipientEstablished;
    if (!channel) throw new Error("No hay canal establecido.");
    const ciphertext = parsePacket(pairNodes.incomingMessage.value.trim(), "message");
    pairNodes.decryptedMessage.textContent =
      "Texto descifrado localmente: " + channel.open(ciphertext, AAD_MESSAGE);
    showPairStatus("Paquete abierto localmente. No se contactó ningún servidor.");
  } catch (error) {
    showPairStatus("No se pudo abrir el paquete. Comprueba el canal y el paquete recibido.", true);
  }
});

pairNodes.reset.addEventListener("click", () => resetPair(true));

openButton.addEventListener("click", async () => {
  if (busy || machine) return;
  const passphrase = passphraseInput.value;
  if (passphrase.length < 12) {
    showStatus("Usa una contraseña única de al menos 12 caracteres.", true);
    return;
  }

  setBusy(true);
  showStatus("Cargando WebAssembly y abriendo el almacén local…");
  try {
    await ensureWasm();
    machine = await OlmMachine.initialize(
      new UserId(SYNTHETIC_USER_ID),
      new DeviceId(deviceId()),
      STORE_NAME,
      passphrase
    );
    const identityKeys = machine.identityKeys;
    try {
      deviceNode.textContent = String(machine.deviceId);
      curveNode.textContent = identityKeys.curve25519.toBase64();
      edNode.textContent = identityKeys.ed25519.toBase64();
    } finally {
      identityKeys.free();
    }
    passphraseInput.value = "";
    showStatus("Motor inicializado. No se envió ningún dato.");
  } catch (error) {
    passphraseInput.value = "";
    showStatus("No se pudo abrir el almacén local. Verifica la contraseña o borra los datos locales de este prototipo e inténtalo otra vez.", true);
    console.error("E2EE prototype initialization failed:", error);
  } finally {
    setBusy(false);
  }
});

closeButton.addEventListener("click", () => {
  if (!machine) return;
  machine.close();
  machine = null;
  clearPublicData();
  showStatus("Motor cerrado. El almacén cifrado permanece guardado en este dispositivo.");
  setBusy(false);
});

window.addEventListener("pagehide", () => {
  resetPair(false);
  if (machine) {
    machine.close();
    machine = null;
  }
});
