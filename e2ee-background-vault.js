(function installKlkE2EEBackgroundVault(){
  "use strict";
  const DB_NAME = "klk-e2ee-background-vault-v1";
  const STORE_NAME = "device-secrets";
  const opened = new Map();
  const operations = new Map();

  function openDatabase(){
    if(opened.has("db")) return opened.get("db");
    const promise = new Promise((resolve,reject)=>{
      const request = indexedDB.open(DB_NAME,1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if(!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
      };
      let failed=false;
      request.onsuccess = () => {
        const db=request.result;
        if(failed){db.close();return;}
        db.onversionchange=()=>{db.close();if(opened.get("db")===promise)opened.delete("db");};
        resolve(db);
      };
      request.onerror = () => {failed=true;reject(new Error("No se pudo abrir el almacén local protegido del cifrado."));};
      request.onblocked = () => {failed=true;reject(new Error("Cierra las otras pestañas de KLK para preparar el cifrado en este teléfono."));};
    });
    opened.set("db",promise);
    // A transient IndexedDB failure must not poison every future retry.
    void promise.catch(()=>{if(opened.get("db")===promise)opened.delete("db");});
    return promise;
  }

  function requestValue(request){
    return new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error("Falló el almacén local protegido."));
    });
  }

  async function readRecord(uid){
    const database=await openDatabase();
    const transaction=database.transaction(STORE_NAME,"readonly");
    return await requestValue(transaction.objectStore(STORE_NAME).get(uid));
  }

  async function writeRecord(uid,record,mode){
    const database=await openDatabase();
    return await new Promise((resolve,reject)=>{
      const transaction=database.transaction(STORE_NAME,"readwrite");
      transaction.objectStore(STORE_NAME)[mode](record,uid);
      transaction.oncomplete=()=>resolve();
      transaction.onerror=()=>reject(transaction.error||new Error("No se pudo guardar la clave local."));
      transaction.onabort=()=>reject(transaction.error||new Error("No se pudo guardar la clave local."));
    });
  }

  function randomPassphrase(){
    const bytes=crypto.getRandomValues(new Uint8Array(48));
    let binary="";
    for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
    bytes.fill(0);
    return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  }

  async function sealPassphrase(passphrase){
    const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const plaintext=new TextEncoder().encode(passphrase);
    try{
      const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,plaintext);
      return {key,iv:new Uint8Array(iv),ciphertext};
    }finally{plaintext.fill(0);iv.fill(0);}
  }

  async function openPassphrase(record){
    if(!record||!record.key||!record.iv||!record.ciphertext)throw new Error("El almacén local del cifrado está incompleto.");
    let plaintext;
    try{
      plaintext=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv},record.key,record.ciphertext));
      const passphrase=new TextDecoder().decode(plaintext);
      if(passphrase.length<12)throw new Error();
      return passphrase;
    }catch{
      throw new Error("No se pudo abrir la clave local protegida de este teléfono.");
    }finally{if(plaintext)plaintext.fill(0);}
  }

  async function serializeOperation(uid,operation){
    if(operations.has(uid))return await operations.get(uid);
    const promise=operation();
    operations.set(uid,promise);
    try{return await promise;}finally{if(operations.get(uid)===promise)operations.delete(uid);}
  }

  async function getOrCreate(uid){
    if(typeof uid!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(uid))throw new TypeError("Cuenta local no válida.");
    return await serializeOperation(uid,async()=>{
      const existing=await readRecord(uid);
      if(existing)return await openPassphrase(existing);
      const passphrase=randomPassphrase();
      const record=await sealPassphrase(passphrase);
      try{
        await writeRecord(uid,record,"add");
        return passphrase;
      }catch(error){
        const winner=await readRecord(uid);
        if(winner)return await openPassphrase(winner);
        throw error;
      }
    });
  }

  async function remember(uid,passphrase){
    if(typeof uid!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(uid))throw new TypeError("Cuenta local no válida.");
    if(typeof passphrase!=="string"||passphrase.length<12||passphrase.length>256)throw new TypeError("Frase local no válida.");
    return await serializeOperation(uid,async()=>{
      const record=await sealPassphrase(passphrase);
      await writeRecord(uid,record,"put");
      return true;
    });
  }

  async function forget(uid){
    const database=await openDatabase();
    return await new Promise((resolve,reject)=>{
      const transaction=database.transaction(STORE_NAME,"readwrite");
      transaction.objectStore(STORE_NAME).delete(uid);
      transaction.oncomplete=()=>resolve();
      transaction.onerror=()=>reject(transaction.error||new Error("No se pudo reiniciar la clave local protegida."));
      transaction.onabort=()=>reject(transaction.error||new Error("No se pudo reiniciar la clave local protegida."));
    });
  }

  window.klkGetBackgroundE2EEPassphrase=getOrCreate;
  window.klkRememberE2EEPassphrase=remember;
  window.klkForgetBackgroundE2EEPassphrase=forget;
})();