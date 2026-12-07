// Browser-local wrapping key. Non-extractable WebCrypto key in IndexedDB.
// Not equivalent to Android hardware-backed Keystore or protection against XSS.
// Existing manual stores must be unlocked successfully before saving their secret.
const DB = "klk-e2ee-unlock-v1";
function openDb() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore("credentials");
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error("Almacén local bloqueado"));
  });
}
async function read(id) {
  const db=await openDb();
  try { return await new Promise((resolve,reject)=>{
    const tx=db.transaction("credentials","readonly");
    const req=tx.objectStore("credentials").get(id);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    tx.onabort=()=>reject(tx.error);
  }); } finally { db.close(); }
}
function accountKey(uid,deviceId) {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(uid)||!/^[A-Za-z0-9._=:-]{1,128}$/.test(deviceId)) throw new Error("Identidad local inválida");
  return JSON.stringify([uid,deviceId]);
}
export async function loadUnlockSecret(uid,deviceId) {
  const id=accountKey(uid,deviceId), record=await read(id);
  if (!record) return null;
  const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv,additionalData:new TextEncoder().encode(id)},record.key,record.ciphertext);
  const view=new Uint8Array(bytes);
  try { return new TextDecoder().decode(view); } finally { view.fill(0); }
}
// Call only after successful opening of the corresponding existing crypto store.
export async function rememberUnlockSecret(uid,deviceId,secret) {
  const id=accountKey(uid,deviceId);
  if(typeof secret!=="string"||secret.length<12) throw new Error("Clave local inválida");
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12)), bytes=new TextEncoder().encode(secret);
  let ciphertext;
  try { ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(id)},key,bytes); } finally { bytes.fill(0); }
  const db=await openDb();
  try { await new Promise((resolve,reject)=>{
    const tx=db.transaction("credentials","readwrite");
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
    tx.onerror=()=>reject(tx.error);
    tx.objectStore("credentials").add({key,iv,ciphertext},id);
  }); } finally { db.close(); }
}
