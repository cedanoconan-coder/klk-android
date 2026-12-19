// Bind a recovered record to the still-authorized encrypted server event.
const enc=new TextEncoder(), PROOF=/^[a-f0-9]{64}$/;
function stable(value,depth=0){
 if(depth>16)throw Error("Evento demasiado profundo.");
 if(value===null||typeof value==="string"||typeof value==="boolean")return value;
 if(typeof value==="number"){if(!Number.isFinite(value))throw Error("Valor inválido.");return value;}
 if(Array.isArray(value))return value.map(x=>stable(x,depth+1));
 if(value&&typeof value==="object"&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null))
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key],depth+1)]));
 throw Error("Evento no serializable.");
}
export function sourceBinding({owner,cid,id,data,at}){
 if(typeof owner!=="string"||!owner||typeof cid!=="string"||!cid||typeof id!=="string"||!id||
    !data||data.type!=="encrypted"||data.encryptionVersion!==1||typeof data.uid!=="string"||!data.uid||
    typeof data.deviceId!=="string"||!data.deviceId||!data.encryptedContent?.content||
    !Number.isSafeInteger(at)||at<=0||Object.prototype.hasOwnProperty.call(data,"expiresAt")||
    data.viewOnceOpenedAt||data.viewOnce||data.type==="view_once"||
    (data.deletedFor!==undefined&&(!Array.isArray(data.deletedFor)||data.deletedFor.includes(owner))))return null;
 const path=data.attachmentStoragePath??null;
 if(path!==null&&(typeof path!=="string"||!path.startsWith("dm/"+cid+"/")||path.includes("..")))return null;
 try{
  const value=JSON.stringify(stable({protocol:"klk-backup-source-v1",owner,cid,id,at,senderUid:data.uid,deviceId:data.deviceId,encryptionVersion:data.encryptionVersion,encryptedContent:data.encryptedContent,attachmentStoragePath:path}));
  return enc.encode(value).length<=256*1024?value:null;
 }catch{return null;}
}
export async function proofForBinding(binding){
 if(typeof binding!=="string"||!binding)return null;
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(binding))),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function recoveredRecordMatches({record,owner,cid,id,data,at}){
 if(!record||record.sourceId!==id||record.at!==at||record.mine!==(data?.uid===owner)||
    typeof record.sourceProof!=="string"||!PROOF.test(record.sourceProof)||
    (record.type==="attachment")!==!!data?.attachmentStoragePath)return false;
 const binding=sourceBinding({owner,cid,id,data,at});
 return binding!==null&&await proofForBinding(binding)===record.sourceProof;
}
