import { initAsync, OlmMachine, UserId, DeviceId } from "./vendor/matrix-sdk-crypto-wasm/index.mjs";

const STORE_NAME = "klk-e2ee-prototype-v1";
const SYNTHETIC_USER_ID = "@klk-prototype:example.invalid";
const DEVICE_ID_KEY = "klk-e2ee-prototype-device-v1";

const openButton = document.querySelector("#openStore");
const closeButton = document.querySelector("#closeStore");
const passphraseInput = document.querySelector("#storePassphrase");
const statusNode = document.querySelector("#status");
const deviceNode = document.querySelector("#deviceId");
const curveNode = document.querySelector("#curveKey");
const edNode = document.querySelector("#edKey");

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
    await initAsync();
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
  if (machine) {
    machine.close();
    machine = null;
  }
});
