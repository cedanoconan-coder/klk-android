
export const MAX=15*1024*1024, MAX_FILE=24*1024*1024;
const enc=new TextEncoder(), dec=new TextDecoder("utf-8",{fatal:true}), rounds=600000;
const aad=enc.encode("klk-chat-archive-v1");
export function eligible(d,uid,cid){
 return d?.type==="encrypted"&&d.encryptionVersion===1&&!!d.encryptedContent?.content&&typeof d.uid==="string"&&typeof d.deviceId==="string"&&!Object.prototype.hasOwnProperty.call(d,"expiresAt")&&!d.viewOnceOpenedAt&&!(d.deletedFor||[]).includes(uid)&&(!d.attachmentStoragePath||(typeof d.attachmentStoragePath==="string"&&d.attachmentStoragePath.startsWith("dm/"+cid+"/")));
}
export function b64(bytes){let s="";for(let i=0;i<bytes.length;i+=24576)s+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));return s;}
export function un64(s,max){if(typeof s!=="string"||s.length>Math.ceil(max/3)*4)throw Error("Límite de archivo.");const v=atob(s);if(v.length>max)throw Error("Límite de archivo.");return Uint8Array.from(v,c=>c.charCodeAt(0));}
async function key(secret,salt){
 if(typeof secret!=="string"||secret.length<16||secret.length>256)throw Error("Frase no válida.");
 const p=enc.encode(secret);
 try{const k=await crypto.subtle.importKey("raw",p,"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:rounds},k,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
 finally{p.fill(0);}
}
export async function seal(payload,secret){
 const plain=enc.encode(JSON.stringify(payload));if(plain.length>MAX){plain.fill(0);throw Error("La copia supera 15 MB.");}
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 try{const ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},await key(secret,salt),plain));return JSON.stringify({format:"klk-chat-archive-v1",cipher:"AES-256-GCM",kdf:"PBKDF2-SHA-256",iterations:rounds,salt:b64(salt),iv:b64(iv),ciphertext:b64(ct)});}
 finally{plain.fill(0);}
}
export async function unseal(raw,secret,uid){
 if(typeof raw!=="string"||raw.length>MAX_FILE)throw Error("Copia demasiado grande.");
 const e=JSON.parse(raw);if(e.format!=="klk-chat-archive-v1"||e.cipher!=="AES-256-GCM"||e.kdf!=="PBKDF2-SHA-256"||e.iterations!==rounds)throw Error("Formato no compatible.");
 const salt=un64(e.salt,16),iv=un64(e.iv,12),ct=un64(e.ciphertext,MAX+16);
 if(salt.length!==16||iv.length!==12||ct.length<16)throw Error("Copia dañada.");
 let plain;
 try{
  plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad},await key(secret,salt),ct));
  const p=JSON.parse(dec.decode(plain));
  if(p.format!=="klk-chat-content-v1"||p.uid!==uid||typeof p.chatName!=="string"||!Array.isArray(p.messages)||p.messages.length>500)throw Error();
  for(const m of p.messages){
   if(!m||!Number.isFinite(m.at)||typeof m.mine!=="boolean"||!["text","sticker","location","attachment"].includes(m.type))throw Error();
   if(["text","sticker"].includes(m.type)&&(typeof m.text!=="string"||m.text.length>2000))throw Error();
   if(m.type==="location"&&(!Number.isFinite(m.latitude)||Math.abs(m.latitude)>90||!Number.isFinite(m.longitude)||Math.abs(m.longitude)>180))throw Error();
   if(m.type==="attachment"&&(typeof m.name!=="string"||typeof m.data!=="string"||m.data.length>Math.ceil(MAX/3)*4))throw Error();
  }return p;
 }catch{throw Error("No se pudo abrir. Revisa la frase y la cuenta de KLK.");}finally{plain?.fill(0);ct.fill(0);}
}
