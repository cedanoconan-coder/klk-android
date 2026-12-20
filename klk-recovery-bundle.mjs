// Portable account-bound wrapper: neither room keys nor message data is plaintext.
// Independent child envelopes retain their existing authentication and readers.
export const BUNDLE_FORMAT="klk-recovery-bundle-v1";
export const BUNDLE_MAX_BYTES=30*1024*1024;
const HISTORY_MAX=24*1024*1024,ITERATIONS=600000,enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const b64=bytes=>{let out="";for(let i=0;i<bytes.length;i+=32768)out+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(out);};
function un64(value,max){
 if(typeof value!=="string"||!value||value.length>Math.ceil(max/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw Error("Manifiesto del respaldo inválido.");
 const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));if(bytes.length>max)throw Error("Manifiesto del respaldo inválido.");return bytes;
}
function scope(uid,password){if(typeof uid!=="string"||!uid||uid.length>256||typeof password!=="string"||password.length<16||password.length>256)throw Error("Cuenta o frase de recuperación inválida.");}
function child(raw,format,max){
 if(typeof raw!=="string"||!raw||raw.length>max||enc.encode(raw).length>max)throw Error("Contenido del respaldo fuera de límites.");
 let e;try{e=JSON.parse(raw);}catch{throw Error("El respaldo contiene un archivo inválido.");}
 if(e?.format!==format||e.cipher!=="AES-256-GCM"||e.kdf!=="PBKDF2-SHA-256"||e.iterations!==ITERATIONS||typeof e.salt!=="string"||!e.salt)throw Error("El respaldo contiene un formato no compatible.");
 if(format==="klk-e2ee-recovery-v1"){if(typeof e.iv!=="string"||!e.iv||typeof e.ciphertext!=="string"||!e.ciphertext)throw Error("El respaldo de claves está dañado.");}
 else if(e.version!==1||!Array.isArray(e.blocks)||!e.blocks.length||e.manifestIndex!==e.blocks.length-1)throw Error("El respaldo de conversaciones está dañado.");
}
function bounds(raw){
 if(typeof raw!=="string"||!raw||raw.length>BUNDLE_MAX_BYTES||enc.encode(raw).length>BUNDLE_MAX_BYTES)throw Error("El respaldo único supera 30 MB. Reduce el alcance o guarda solo claves.");
}
async function digest(raw){return b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(raw))));}
async function key(password,salt){
 const bytes=enc.encode(password);try{
  const material=await crypto.subtle.importKey("raw",bytes,"PBKDF2",false,["deriveKey"]);
  return await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:ITERATIONS},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 }finally{bytes.fill(0);}
}
const aad=uid=>enc.encode(JSON.stringify([BUNDLE_FORMAT,1,uid]));
async function manifest(keys,history){
 child(keys,"klk-e2ee-recovery-v1",BUNDLE_MAX_BYTES);child(history,"klk-full-backup-v1",HISTORY_MAX);
 return {version:1,keysHash:await digest(keys),historyHash:await digest(history),keysBytes:enc.encode(keys).length,historyBytes:enc.encode(history).length};
}
export async function sealRecoveryBundle({uid,password,keys,history}){
 scope(uid,password);
 // Refuse oversized input before hashing or allocating a larger wrapper.
 if(typeof keys!=="string"||typeof history!=="string"||keys.length+history.length>BUNDLE_MAX_BYTES)throw Error("El respaldo único supera 30 MB. Reduce el alcance o guarda solo claves.");
 const report=await manifest(keys,history),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),plain=enc.encode(JSON.stringify(report));
 try{
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(uid)},await key(password,salt),plain);
  const raw=JSON.stringify({format:BUNDLE_FORMAT,version:1,cipher:"AES-256-GCM",kdf:"PBKDF2-SHA-256",iterations:ITERATIONS,salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext)),keys,history});
  bounds(raw);return raw;
 }finally{plain.fill(0);}
}
export async function openRecoveryBundle({raw,uid,password}){
 scope(uid,password);bounds(raw);
 let e;try{e=JSON.parse(raw);}catch{throw Error("El respaldo único no es válido.");}
 if(e?.format!==BUNDLE_FORMAT||e.version!==1||e.cipher!=="AES-256-GCM"||e.kdf!=="PBKDF2-SHA-256"||e.iterations!==ITERATIONS)throw Error("Formato de respaldo único no compatible.");
 const salt=un64(e.salt,16),iv=un64(e.iv,12),ct=un64(e.ciphertext,1024);
 if(salt.length!==16||iv.length!==12||ct.length<16)throw Error("Manifiesto del respaldo inválido.");
 let plain;
 try{
  plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad(uid)},await key(password,salt),ct));
  const report=JSON.parse(dec.decode(plain)),expected=await manifest(e.keys,e.history);
  if(report?.version!==1||report.keysHash!==expected.keysHash||report.historyHash!==expected.historyHash||report.keysBytes!==expected.keysBytes||report.historyBytes!==expected.historyBytes)throw Error("integrity");
  return {keys:e.keys,history:e.history};
 }catch{throw Error("El respaldo único está dañado o no corresponde a esta cuenta y frase.");}
 finally{plain?.fill(0);ct.fill(0);}
}
