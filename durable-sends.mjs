// Device-local encrypted drafts. This is distinct from the E2EE wire envelope:
 // the latter is generated only after checking the current conversation and devices.
const DB="klk-durable-sends-v1",ROWS="pending",KEYS="keys",RESTORED="restored";
const LIMIT=100*1024*1024,COUNT=100;
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
const walk=(source,visit,query)=>new Promise((ok,no)=>{const r=source.openCursor(query);r.onerror=()=>no(r.error);r.onsuccess=()=>{const cursor=r.result;if(!cursor){ok();return;}try{visit(cursor.value);cursor.continue();}catch(e){no(e);}};});
const done=t=>new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error||Error("No se guardó el envío."));});
const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,256}$/.test(v);
const keyOf=(uid,cid,mid)=>JSON.stringify([uid,cid,mid]);
const aad=(r,part)=>new TextEncoder().encode(JSON.stringify([r.uid,r.cid,r.mid,r.at,part]));
async function seal(crypto,key,r,part,bytes){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv,cipher:await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(r,part)},key,bytes)};
}
async function unseal(crypto,key,r,part,value){
 return crypto.subtle.decrypt({name:"AES-GCM",iv:value.iv,additionalData:aad(r,part)},key,value.cipher);
}
export function createDurableSendStore({indexedDB=globalThis.indexedDB,crypto=globalThis.crypto}={}){
 let opening;
 const open=()=>opening||(opening=new Promise((ok,no)=>{
  if(!indexedDB||!crypto?.subtle){no(Error("Almacenamiento protegido no disponible."));return;}
  const r=indexedDB.open(DB,2);
  let blocked=false;
  r.onupgradeneeded=event=>{
   const db=r.result;
   if(event.oldVersion<1){
    db.createObjectStore(ROWS,{keyPath:"key"}).createIndex("uid","uid");
    db.createObjectStore(KEYS);
   }
   db.createObjectStore(RESTORED);
  };
  r.onsuccess=()=>{
   const db=r.result;
   if(blocked){db.close();return;}
   db.onversionchange=()=>{db.close();opening=null;};
   ok(db);
  };
  r.onerror=()=>{if(!blocked)opening=null;no(r.error);};
  r.onblocked=()=>{blocked=true;opening=null;no(Error("Cierra otra pestaña de KLK."));};
 }));
 async function tx(name,mode,fn){
  const db=await open(),t=db.transaction(name,mode),end=done(t);end.catch(()=>{});
  try{const result=await fn(t.objectStore(name));await end;return result;}catch(e){try{t.abort();}catch{}await end.catch(()=>{});throw e;}
 }
 async function getKey(uid,create=false){
  let key=await tx(KEYS,"readonly",s=>req(s.get(uid)));
  if(key||!create)return key;
  const candidate=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  return tx(KEYS,"readwrite",async s=>{
   const existing=await req(s.get(uid));if(existing)return existing;
   await req(s.add(candidate,uid));return candidate;
  });
 }
 async function raw(uid,cid,mid){return tx(ROWS,"readonly",s=>req(s.get(keyOf(uid,cid,mid))));}
 async function decode(r){
  const key=await getKey(r.uid);if(!key)throw Error("Falta la clave local de los envíos.");
  const meta=JSON.parse(new TextDecoder().decode(await unseal(crypto,key,r,"meta",r.meta)));
  const bytes=r.file?await unseal(crypto,key,r,"file",r.file):null;
  return {uid:r.uid,cid:r.cid,mid:r.mid,at:r.at,meta,bytes};
 }
 return {
  async readRestoredChats(uid){
   if(!id(uid))return [];
   const row=await tx(RESTORED,"readonly",s=>req(s.get(uid)));
   if(!row)return [];
   const key=await getKey("restored:"+uid);
   if(!key)throw Error("Falta la clave local del historial recuperado.");
   const bytes=await unseal(crypto,key,{uid},"restored-chats-v1",row);
   return JSON.parse(new TextDecoder().decode(bytes));
  },
  async writeRestoredChats(uid,chats,valid){
   if(!id(uid)||!valid())throw Error("La sesión cambió.");
   const bytes=new TextEncoder().encode(JSON.stringify(chats));
   if(bytes.byteLength>30*1024*1024)throw Error("Se alcanzó el límite de historial recuperado (30 MB).");
   const key=await getKey("restored:"+uid,true);
   const row=await seal(crypto,key,{uid},"restored-chats-v1",bytes);
   await tx(RESTORED,"readwrite",async s=>{
    if(!valid())throw Error("La sesión cambió.");
    await req(chats.length?s.put(row,uid):s.delete(uid));
    if(!valid())throw Error("La sesión cambió.");
   });
  },
  async enqueue({uid,cid,mid,meta,file=null}){
   if(!id(uid)||!id(mid)||typeof cid!=="string"||cid.length>512||!cid.split("__").includes(uid)||!meta||!["text","media"].includes(meta.kind))throw Error("Envío no válido.");
   if(![0,24,168,2160].includes(meta.hours))throw Error("Privacidad no válida.");
   if((meta.kind==="media")!==!!file||file&&(!(file instanceof Blob)||!file.size||file.size>20*1024*1024))throw Error("Archivo no válido o demasiado grande.");
   const r={key:keyOf(uid,cid,mid),uid,cid,mid,at:Date.now(),size:(file?.size||0)};
   const key=await getKey(uid,true),encoded=new TextEncoder().encode(JSON.stringify(meta));
   if(encoded.byteLength>256*1024)throw Error("Mensaje demasiado grande.");
   r.size+=encoded.byteLength;r.meta=await seal(crypto,key,r,"meta",encoded);
   if(file)r.file=await seal(crypto,key,r,"file",await file.arrayBuffer());
   await tx(ROWS,"readwrite",async s=>{
    if(await req(s.get(r.key)))throw Error("El envío ya está guardado.");
    let count=0,total=0;await walk(s,x=>{count++;total+=x.size;});
    if(count>=COUNT||total+r.size>LIMIT)throw Error("La cola local está llena (100 MB).");
    await req(s.add(r));
   });return mid;
  },
  async list(uid){if(!id(uid))return [];const rows=[];await tx(ROWS,"readonly",s=>walk(s.index("uid"),r=>{if(r.uid===uid)rows.push({uid:r.uid,cid:r.cid,mid:r.mid,at:r.at,hasAttachment:!!r.file});},uid));return rows.sort((a,b)=>a.at-b.at);},
  async read(uid,cid,mid){const r=await raw(uid,cid,mid);return r&&r.uid===uid?decode(r):null;},
  async stage(uid,cid,mid,fields){
   const r=await raw(uid,cid,mid);if(!r||r.uid!==uid)throw Error("Envío no disponible.");
   const key=await getKey(uid),meta=JSON.parse(new TextDecoder().decode(await unseal(crypto,key,r,"meta",r.meta)));
   meta.stage=fields;const sealed=await seal(crypto,key,r,"meta",new TextEncoder().encode(JSON.stringify(meta)));
   await tx(ROWS,"readwrite",async s=>{const current=await req(s.get(r.key));if(!current||current.at!==r.at)throw Error("Envío no disponible.");current.meta=sealed;await req(s.put(current));});
  },
  async remove(uid,cid,mid){await tx(ROWS,"readwrite",s=>req(s.delete(keyOf(uid,cid,mid))));}
 };
}
// Legacy clients take an exclusive account lock. New clients can coexist
// under a shared account lock, but only one context may own a given draft.
function withAccount({locks,uid,valid},work){
 if(!locks?.request||!valid())return Promise.resolve(false);
 return locks.request("klk-durable-sends:"+uid,{mode:"shared",ifAvailable:true},
  lock=>lock&&valid()?work():false);
}
async function dispatchRow({store,uid,locks,valid,eligible=()=>true,send,onSettled=()=>{}},row){
 const allowed=()=>row.uid===uid&&valid()&&eligible(row);
 if(!allowed())return false;
 const key="klk-durable-row:"+keyOf(uid,row.cid,row.mid);
 return locks.request(key,{mode:"exclusive",ifAvailable:true},async lock=>{
  if(!lock||!allowed())return false;
  // Read inside the lock: a prior attempt may have staged or removed this ID.
  const draft=await store.read(uid,row.cid,row.mid);
  if(!draft)return true;
  if(!allowed()||draft.uid!==uid||draft.cid!==row.cid||draft.mid!==row.mid)return false;
  const result=await send(draft,allowed);
  if(result!=="confirmed"&&result!=="expired")return false;
  await store.remove(uid,row.cid,row.mid);
  await onSettled(row,result);
  return true;
 });
}
// A newly persisted text goes directly to its row, even during recovery.
export function dispatchDurableText(options,row){
 return withAccount(options,()=>dispatchRow(options,row));
}
// Only one recovery sweep per account. Keep pending data on ambiguous errors.
export function drainDurableSends(options){
 const {store,uid,locks,valid}=options;
 return withAccount(options,()=>locks.request("klk-durable-sweep:"+uid,{mode:"exclusive",ifAvailable:true},async lock=>{
  if(!lock||!valid())return false;
  const rows=await store.list(uid);
  async function drainRows(pending){
   for(const row of pending){
    if(!valid())break;
    try{await dispatchRow(options,row);}
    catch(error){if(!valid())break;console.warn("KLK: envío conservado para reintentar",error?.code||error?.name||"error");}
   }
  }
  // Keep one upload in flight during recovery while texts advance independently.
  await Promise.all([
   drainRows(rows.filter(row=>row.hasAttachment===false)),
   drainRows(rows.filter(row=>row.hasAttachment!==false))
  ]);
  return true;
 }));
}
