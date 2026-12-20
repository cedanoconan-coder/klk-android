// The unified picker only dispatches recognized encrypted formats; each existing
// importer still independently authenticates the copy and binds it to the account.
export function backupKind(raw,size){
 if(!Number.isSafeInteger(size)||size<=0||size>30*1024*1024||typeof raw!=="string"||raw.length>30*1024*1024)throw Error("Selecciona una copia válida de hasta 30 MB.");
 let data;try{data=JSON.parse(raw);}catch{throw Error("El archivo no es una copia cifrada de KLK.");}
 if(data?.format==="klk-recovery-bundle-v1")return "bundle";
 if(data?.format==="klk-e2ee-recovery-v1")return "keys";
 if(data?.format==="klk-full-backup-v1"||data?.format==="klk-chat-archive-v1"){
  if(size>24*1024*1024)throw Error("La copia de conversaciones supera 24 MB.");
  return "history";
 }
 throw Error("El archivo no es una copia cifrada de KLK.");
}

// A recovery may use one file or a compatible keys + history pair.
// Validate the history before changing the device's key store.
function check(guard){if(!guard())throw Error("La sesión de recuperación cambió o KLK está bloqueado.");}
export async function prepareRecoverySelection({files,uid,password,guard=()=>true}){
 check(guard);
 const selected=Array.from(files||[]);
 if(selected.length<1||selected.length>2)throw Error("Selecciona una copia o los dos archivos: claves e historial.");
 if(selected.some(file=>!Number.isSafeInteger(file?.size)||file.size<=0||file.size>30*1024*1024)||selected.reduce((n,file)=>n+file.size,0)>54*1024*1024)throw Error("Las copias superan los límites permitidos.");
 const result={keys:null,history:null};
 for(const file of selected){
  const raw=await file.text();check(guard);
  const kind=backupKind(raw,file.size);
  if(kind==="bundle"){
   if(selected.length!==1)throw Error("El respaldo único ya incluye claves e historial. Selecciónalo sin otros archivos.");
   const {openRecoveryBundle}=await import("./klk-recovery-bundle.mjs");check(guard);
   const bundle=await openRecoveryBundle({raw,uid,password});check(guard);
   result.keys=bundle.keys;result.history=bundle.history;continue;
  }
  if(result[kind]!==null)throw Error("Elige solo una copia de claves y una de conversaciones.");
  result[kind]=raw;
 }
 if(result.keys&&result.history){
  const envelope=JSON.parse(result.history);
  if(envelope.format==="klk-full-backup-v1"){
   const [{openFullBackup},{summarizeChatBackup}]=await Promise.all([import("./klk-full-backup-format.mjs"),import("./klk-full-backup-chat-items.mjs")]);check(guard);
   const restored=await openFullBackup({envelope,uid,password});check(guard);
   summarizeChatBackup(restored.items,uid);check(guard);
  }else{
   const {unseal}=await import("./klk-chat-archive.mjs");check(guard);
   await unseal(result.history,password,uid);check(guard);
  }
 }
 check(guard);return result;
}
