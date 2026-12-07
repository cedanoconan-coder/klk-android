import {loadUnlockSecret,rememberUnlockSecret} from "./e2ee-browser-unlock.js";
function nativeVault(){
  const cap=globalThis.Capacitor;
  if(!cap?.isNativePlatform?.()) return null;
  const plugin=cap.Plugins?.KlkE2eeVault || cap.registerPlugin?.("KlkE2eeVault");
  if(!plugin) throw new Error("Almacén nativo no disponible");
  return plugin;
}
export async function loadPlatformSecret(uid,deviceId){
  const vault=nativeVault();
  if(vault) return (await vault.loadSecret({uid,deviceId})).secret ?? null;
  return loadUnlockSecret(uid,deviceId);
}
export async function rememberPlatformSecret(uid,deviceId,secret){
  const vault=nativeVault();
  if(vault) return vault.rememberSecret({uid,deviceId,secret});
  return rememberUnlockSecret(uid,deviceId,secret);
}
// A missing credential is not evidence that the existing crypto store is empty.
// Never regenerate a secret automatically for an existing device.
