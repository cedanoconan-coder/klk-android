// The unified picker only dispatches recognized encrypted formats; each existing
// importer still independently authenticates the copy and binds it to the account.
export function backupKind(raw,size){
 if(!Number.isSafeInteger(size)||size<=0||size>30*1024*1024||typeof raw!=="string"||raw.length>30*1024*1024)throw Error("Selecciona una copia válida de hasta 30 MB.");
 let data;try{data=JSON.parse(raw);}catch{throw Error("El archivo no es una copia cifrada de KLK.");}
 if(data?.format==="klk-e2ee-recovery-v1")return "keys";
 if(data?.format==="klk-full-backup-v1"||data?.format==="klk-chat-archive-v1"){
  if(size>24*1024*1024)throw Error("La copia de conversaciones supera 24 MB.");
  return "history";
 }
 throw Error("El archivo no es una copia cifrada de KLK.");
}
